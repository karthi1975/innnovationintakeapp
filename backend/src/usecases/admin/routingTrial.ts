// GET /api/admin/types/{typeId}/draft/routing-trial (ARCH-all-screens ADR-S9): what the draft's routing rules would do to requests that were
// already sent. The same rule code runs twice on the same stored answers; no AI, and nothing is written.
//
// "Before" is the rules published NOW, not the version a request was sent on and not the routing stored on it: the question is what publishing
// this draft changes. Decisions of a person or the AI are left out on both sides. Each side applies its own definition's show/hide conditions.
import type { RoutingTrialChange, RoutingTrialQuery, RoutingTrialResponse } from '@intake/shared/api/admin';
import type { AnswerValue, Definition, DomainId, Question, TypeId } from '@intake/shared/definitions/types';
import { effectiveAnswers } from '@intake/shared/engine/answers/index';
import { canonical } from '@intake/shared/engine/answers/value';
import { UNKNOWN } from '@intake/shared/engine/condition/evaluate';
import { computeRouting } from '@intake/shared/engine/routing/index';
import type { DomainRoutingResult } from '@intake/shared/engine/routing/types';
import { checkCondition } from '@intake/shared/lint/conditions';
import { createContext } from '@intake/shared/lint/context';
import type { SubmissionReader } from '@intake/shared/ports/index';
import type { AuthContext, SubmissionAggregate, SubmissionSummary } from '@intake/shared/ports/models';
import { DomainError, invalid, notFound } from '../../http/domainError.ts';
import type { AdminDeps } from './deps.ts';
import { groupByEntity, issueSentence, requireAdmin, requireType } from './shared.ts';

const MAX_TRIED = 500;
/** The most requests (or versions) read at the same time. */
const READ_AT_ONCE = 20;
const PAGE = 200;

type TrialDeps = AdminDeps & { submissionReader: Pick<SubmissionReader, 'load' | 'listByStage'> };

/** Reads `items` a group at a time, in order. */
async function inGroups<T, R>(items: readonly T[], read: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += READ_AT_ONCE) out.push(...(await Promise.all(items.slice(i, i + READ_AT_ONCE).map(read))));
  return out;
}

// ── which requests ──

/** A draft, or one that was withdrawn as a draft: its own version numbers every request that is sent, and this one has no number. */
function neverSent(def: Definition | undefined, s: SubmissionSummary): boolean {
  if (def?.workflow.stages.find((x) => x.id === s.stage)?.kind === 'draft') return true;
  return s.reference === undefined && def?.workflow.transitions.some((t) => t.effects?.includes('assignReference')) === true;
}

/**
 * The newest sent requests, by the date they entered their stage (the index holds no other). Every published version is read for its stages,
 * because a request stays on the version it was sent on. At most one row more than the limit is read per stage; that one tells there are more.
 */
async function newestSent(deps: TrialDeps, typeId: TypeId): Promise<{ sent: SubmissionSummary[]; more: boolean }> {
  const versions = await inGroups(await deps.definitions.listVersions(typeId), (v) => deps.definitions.getPublished(typeId, v));
  const defs = new Map(versions.flatMap((d) => (d === null ? [] : [[d.version, d] as const])));
  const stages = new Set([...defs.values()].flatMap((d) => d.workflow.stages.filter((s) => s.kind !== 'draft').map((s) => s.id)));
  const sent: SubmissionSummary[] = [];
  let more = false;
  for (const stage of stages) {
    let read = 0;
    let skipped = 0;
    let cursor: string | undefined;
    do {
      const page = await deps.submissionReader.listByStage(typeId, stage, {
        newestFirst: true,
        limit: Math.min(PAGE, MAX_TRIED + 1 - read),
        ...(cursor !== undefined ? { cursor } : {}),
      });
      const kept = page.items.filter((s) => !neverSent(defs.get(s.definitionVersion), s));
      sent.push(...kept);
      read += page.items.length;
      skipped += page.items.length - kept.length;
      cursor = page.cursor;
    } while (cursor !== undefined && read <= MAX_TRIED);
    // Rows that were never sent took the place of older ones that may have been.
    if (cursor !== undefined && skipped > 0) more = true;
  }
  sent.sort((a, b) => b.stageEnteredAt.localeCompare(a.stageEnteredAt) || b.id.localeCompare(a.id));
  return { sent: sent.slice(0, MAX_TRIED), more: more || sent.length > MAX_TRIED };
}

// ── one request, both rule sets ──

type Outcome = 'same' | 'added' | 'removed' | 'undecided';
interface Compared {
  domain: DomainId;
  outcome: Outcome;
  /** Routed by both, when `same`. */
  routed: boolean;
  before: DomainRoutingResult | undefined;
  after: DomainRoutingResult | undefined;
}

const resultsOf = (def: Definition, answers: SubmissionAggregate['answers']): Map<DomainId, DomainRoutingResult> =>
  new Map(computeRouting(def, { answers: effectiveAnswers(def, answers) }).results.map((r) => [r.domain, r]));

/** The part of a rule that decides, as text; a manual domain has no rule. */
const ruleText = (def: Definition, domain: DomainId): string => {
  const rule = def.routing.rules.find((r) => r.domain === domain);
  return rule?.mode === 'computed' ? canonical(rule.when) : String(rule?.mode);
};

/** The IT domains of both rule sets, the draft's order first. */
const domainsOf = (published: Definition, draft: Definition): DomainId[] => [...new Set([...draft.routing.rules, ...published.routing.rules].map((r) => r.domain))];

function comparer(published: Definition, draft: Definition): (answers: SubmissionAggregate['answers']) => Compared[] {
  const domains = domainsOf(published, draft).map((domain) => ({ domain, sameRule: ruleText(published, domain) === ruleText(draft, domain) }));
  return (answers) => {
    const [old, now] = [resultsOf(published, answers), resultsOf(draft, answers)];
    /** Neither side decides, and the rule and all it read are the same. */
    const stillOpen = (c: Compared, sameRule: boolean): boolean => sameRule && canonical(c.before?.trace) === canonical(c.after?.trace);
    const rows = domains.map(({ domain, sameRule }): Compared => {
      const [before, after] = [old.get(domain), now.get(domain)];
      // A side without a rule for the domain does not route it.
      const [was, is] = [before === undefined ? false : before.final, after === undefined ? false : after.final];
      const row: Compared = { domain, outcome: 'same', routed: was === true && is === true, before, after };
      if (was === null || is === null) return { ...row, outcome: was === is && stillOpen(row, sameRule) ? 'same' : 'undecided' };
      return was === is ? row : { ...row, outcome: is ? 'added' : 'removed' };
    });
    // A domain that waits on the count of the others is only the same when none of the others moved.
    const moved = rows.some((r) => r.after?.pass !== 2 && r.outcome !== 'same');
    return rows.map((r) => (moved && r.after?.pass === 2 && r.after.final === null ? { ...r, outcome: 'undecided' } : r));
  };
}

// ── why ──

/** A closed answer in words: Yes, No, or the labels of the chosen options. Anything else (typed text, a number, an unknown option) is nothing. */
function closedAnswer(q: Question | undefined, value: unknown): string | undefined {
  const label = (id: unknown): string[] => q?.options?.filter((o) => o.id === id).map((o) => o.label) ?? [];
  const yesNo = (v: unknown): string | undefined => (typeof v === 'boolean' ? (v ? 'Yes' : 'No') : undefined);
  const part = typeof value === 'object' && value !== null ? (value as { value?: unknown; selected?: unknown }) : {};
  switch (q?.type) {
    case 'yesNo':
      return yesNo(value);
    case 'yesNoDescribe':
      return yesNo(part.value);
    case 'singleChoice':
      return label(value)[0];
    case 'multiChoice':
      return (Array.isArray(part.selected) ? part.selected.flatMap(label) : []).join(', ') || undefined;
    default:
      return undefined;
  }
}

/** The answers that brought the domain in, by the rules that do: the draft's for one that is added, the published ones for one that is left out. */
function becauseOf(c: Compared, published: Definition, draft: Definition): RoutingTrialChange['because'] {
  const [def, result] = c.outcome === 'added' ? [draft, c.after] : [published, c.before];
  const out: RoutingTrialChange['because'] = [];
  for (const leaf of result?.trace ?? []) {
    const id = leaf.ref !== undefined && 'answer' in leaf.ref ? leaf.ref.answer : undefined;
    if (id === undefined || leaf.result === UNKNOWN || out.some((b) => b.questionId === id)) continue;
    const answer = closedAnswer(
      def.questions.find((q) => q.id === id),
      leaf.actual as AnswerValue | undefined,
    );
    if (answer !== undefined) out.push({ domain: c.domain, questionId: id, answer });
  }
  return out;
}

// ── the route ──

/** The same check the editor and the publish step make, on every rule of the draft. */
function checkRules(draft: Definition): void {
  const ctx = createContext(draft, {});
  draft.routing.rules.forEach((r, i) => {
    if (r.mode === 'computed') checkCondition(ctx, r.when, { kind: 'routing', pass: r.pass }, `routing.rules[${i}].when`, { kind: 'routing rule', id: r.domain });
  });
  const errors = ctx.issues.filter((i) => i.severity === 'error');
  if (errors.length === 0) return;
  throw new DomainError('UNPROCESSABLE', 'A routing rule cannot be tried yet. Fix the rule first.', {
    blockedBy: errors.map(issueSentence),
    fieldErrors: groupByEntity(errors),
  });
}

export async function tryRouting(deps: TrialDeps, actor: AuthContext, typeId: TypeId, query: RoutingTrialQuery = {}): Promise<RoutingTrialResponse> {
  requireAdmin(actor);
  await requireType(deps, typeId);
  const stored = await deps.definitionStore.getDraft(typeId);
  if (!stored) throw notFound('There is no draft yet. Open one first.');
  const { body: draft, revision } = stored;
  checkRules(draft);
  const published = await deps.definitions.getPublished(typeId);
  if (!published) return { revision, tried: 0, undecided: 0, perDomain: [], changed: [] };
  const domains = domainsOf(published, draft);
  if (query.domain !== undefined && !domains.includes(query.domain))
    throw invalid('That IT domain has no routing rule.', { domain: ['Neither the draft nor the published version has a rule for this IT domain.'] });

  const { sent, more } = await newestSent(deps, typeId);
  const compare = comparer(published, draft);
  const counts = new Map((query.domain !== undefined ? [query.domain] : domains).map((domain) => [domain, { domain, before: 0, after: 0 }]));
  const res: RoutingTrialResponse = { revision, tried: 0, undecided: 0, ...(more ? { truncated: true as const } : {}), perDomain: [...counts.values()], changed: [] };
  // Only what the reply needs is kept of a request, so a group of whole requests is held at a time.
  const tried = await inGroups(sent, async (s) => {
    const agg = await deps.submissionReader.load(s.id);
    return agg && { id: agg.id, reference: agg.reference, title: agg.title, rows: compare(agg.answers).filter((r) => counts.has(r.domain)) };
  });
  for (const t of tried) {
    if (t === null) continue;
    res.tried += 1;
    for (const r of t.rows) {
      const count = counts.get(r.domain)!;
      if (r.outcome === 'removed' || r.routed) count.before += 1;
      if (r.outcome === 'added' || r.routed) count.after += 1;
    }
    const of = (outcome: Outcome): Compared[] => t.rows.filter((r) => r.outcome === outcome);
    const [added, removed] = [of('added'), of('removed')];
    if (added.length + removed.length > 0) {
      res.changed.push({
        id: t.id,
        ...(t.reference !== undefined ? { reference: t.reference } : {}),
        title: t.title,
        added: added.map((r) => r.domain),
        removed: removed.map((r) => r.domain),
        because: [...added, ...removed].flatMap((r) => becauseOf(r, published, draft)),
      });
    } else if (of('undecided').length > 0) res.undecided += 1;
  }
  return res;
}
