// The checks the requester kept when sending (`routing.checkKept`), as the coordinator reads them, and how one is dismissed.
// Staff only: nothing here is reachable from a requester-facing response.
import type { DismissKeptCheckResponse, KeptCheckView } from '@intake/shared/api/workspace';
import type { Definition, DomainId, Question } from '@intake/shared/definitions/types';
import { answerChecks } from '@intake/shared/engine/checks/index';
import type { CheckKept, WorkflowSubmission } from '@intake/shared/engine/workflow/index';
import type { AuthContext, HistoryEvent } from '@intake/shared/ports/models';
import { DomainError, notFound } from '../../http/domainError.ts';
import { authorize, loadSubmission, toAggregate } from '../submissions/access.ts';
import type { WorkspaceDeps } from './deps.ts';
import { buildRoutingPreview } from './preview.ts';
import { currentRouting } from './routingState.ts';

const titleCase = (id: string): string => (id === '' ? id : id.charAt(0).toUpperCase() + id.slice(1));

/** The label of the answer that was kept: the option's label, else Yes / No for a yes-or-no question, else the id. */
function answerLabelOf(q: Question | undefined, answer: string): string {
  const option = q?.options?.find((o) => o.id === answer);
  if (option) return option.label;
  return titleCase(answer);
}

/** Whether a routing rule's condition reads the answer to this question (a walk over the condition tree, by the `answer` key). */
function readsQuestion(node: unknown, questionId: string): boolean {
  if (Array.isArray(node)) return node.some((n) => readsQuestion(n, questionId));
  if (typeof node !== 'object' || node === null) return false;
  return Object.entries(node).some(([k, v]) => (k === 'answer' && v === questionId) || readsQuestion(v, questionId));
}

/** Domains whose rule reads this question and that are not routed now: the ones the other answer might have added. */
function domainsToAdd(def: Definition, ws: WorkflowSubmission, actor: AuthContext, questionId: string): { id: DomainId; label: string }[] {
  const rows = buildRoutingPreview(def, ws, actor).rows;
  return def.routing.rules
    .filter((r) => r.mode === 'computed' && readsQuestion(r.when, questionId))
    .flatMap((r) => {
      const row = rows.find((x) => x.domain === r.domain);
      return row !== undefined && row.routed === false ? [{ id: r.domain, label: row.label }] : [];
    });
}

/** As `domainsToAdd`, from the routing engine alone (no actor): the domains whose rule reads the question and that are not routed. */
function domainsNotRouted(def: Definition, ws: WorkflowSubmission, questionId: string): DomainId[] {
  const results = currentRouting(def, ws).results;
  return def.routing.rules.filter((r) => r.mode === 'computed' && readsQuestion(r.when, questionId)).flatMap((r) => (results.find((x) => x.domain === r.domain)?.final === false ? [r.domain] : []));
}

/**
 * An automatic add closes a kept check it answers (ARCH ai-routing-adds 6.1): an open kept check whose "Add <Domain>" list held one of
 * the `added` domains and is empty once they are routed. A kept check the add did not touch, or only part-answered, stays. Closing sets
 * `closedByAi` and `dismissedAt`, so every reader of open kept checks already skips it. Pure: the caller writes it.
 */
export function closeKeptChecksAnsweredBy(def: Definition, before: WorkflowSubmission, after: WorkflowSubmission, added: readonly DomainId[], now: string): { checkKept: CheckKept[]; closed: { questionId: string; domain: DomainId }[] } | undefined {
  const kept = before.routing?.checkKept;
  if (!kept || kept.every((k) => k.dismissedAt !== undefined)) return undefined;
  const closed: { questionId: string; domain: DomainId }[] = [];
  const checkKept = kept.map((k) => {
    if (k.dismissedAt !== undefined) return k;
    const hit = domainsNotRouted(def, before, k.questionId).find((d) => added.includes(d));
    if (hit === undefined || domainsNotRouted(def, after, k.questionId).length > 0) return k;
    closed.push({ questionId: k.questionId, domain: hit });
    return { ...k, dismissedAt: now, closedByAi: { domain: hit, at: now } };
  });
  return closed.length > 0 ? { checkKept, closed } : undefined;
}

/** How many kept checks on a request's stored `extra.routing` the coordinator has not dismissed. */
export function openKeptCount(extra: Record<string, unknown>): number {
  const kept = (extra['routing'] as { checkKept?: unknown } | undefined)?.checkKept;
  return Array.isArray(kept) ? kept.filter((k) => (k as { dismissedAt?: unknown }).dismissedAt === undefined).length : 0;
}

/** The open (not dismissed) kept checks, each with its question, its answer's label and the quote recomputed from the current answers. */
export function openKeptChecks(def: Definition, ws: WorkflowSubmission, actor: AuthContext): KeptCheckView[] {
  const kept = (ws.routing?.checkKept ?? []).filter((k) => k.dismissedAt === undefined);
  if (kept.length === 0) return [];
  const present = answerChecks(def, ws.answers);
  return kept.map((k) => {
    const q = def.questions.find((x) => x.id === k.questionId);
    // A word check's sentence is recomputed from the current answers; an AI check's quote was stored with it (the AI cannot be asked again).
    const quote = k.raisedBy === 'ai' ? k.quote : present.find((c) => c.questionId === k.questionId && c.phrase === k.phrase)?.quote;
    const domains = domainsToAdd(def, ws, actor, k.questionId);
    return {
      questionId: k.questionId,
      questionLabel: q?.label ?? k.questionId,
      answerLabel: answerLabelOf(q, k.answer),
      phrase: k.phrase,
      ...(k.raisedBy === 'ai' ? { raisedBy: 'ai' as const } : {}),
      ...(quote !== undefined ? { quote } : {}),
      ...(domains.length > 0 ? { domains } : {}),
    };
  });
}

/**
 * POST /api/submissions/{id}/kept-checks/{questionId}/dismiss. The intake coordinator (or an admin) sets `dismissedAt` on the kept
 * check; the record stays. Repeating it changes nothing and writes nothing (no second audit entry).
 */
export async function dismissKeptCheck(deps: WorkspaceDeps, actor: AuthContext, id: string, questionId: string): Promise<DismissKeptCheckResponse> {
  const loaded = await loadSubmission(deps, id);
  const { ws, def } = loaded;
  authorize('dismissKeptCheck', actor, { submission: ws });
  const kept = ws.routing?.checkKept ?? [];
  const target = kept.find((k) => k.questionId === questionId);
  if (!target) throw notFound('That kept check was not found.');
  if (target.dismissedAt !== undefined) return { questionId, version: ws.version, dismissedAt: target.dismissedAt, keptChecks: openKeptChecks(def, ws, actor) };

  const now = deps.clock.now();
  const nextKept = kept.map((k) => (k.questionId === questionId && k.dismissedAt === undefined ? { ...k, dismissedAt: now } : k));
  const next: WorkflowSubmission = { ...ws, routing: { ...ws.routing!, checkKept: nextKept }, updatedAt: now };
  const event: HistoryEvent = {
    id: deps.ids.ulid(),
    submissionId: ws.id,
    typeId: ws.typeId,
    at: now,
    actor: { oid: actor.oid, name: actor.name },
    action: 'keptCheckDismissed',
    visibility: 'staff',
    detail: { questionId },
  };
  let committed;
  try {
    committed = await deps.submissionWriter.commit(toAggregate(next), ws.version, [event]);
  } catch (error) {
    if (error instanceof DomainError && error.code === 'CONFLICT') {
      // Someone else changed the request, maybe dismissed this very check: look again before giving up.
      const again = await loadSubmission(deps, id);
      const done = again.ws.routing?.checkKept?.find((k) => k.questionId === questionId)?.dismissedAt;
      if (done !== undefined) return { questionId, version: again.ws.version, dismissedAt: done, keptChecks: openKeptChecks(again.def, again.ws, actor) };
    }
    throw error;
  }
  return { questionId, version: committed.version, dismissedAt: now, keptChecks: openKeptChecks(def, { ...next, version: committed.version }, actor) };
}
