// PATCH /api/submissions/{id}/doors/answers (ARCH-door-requirements section 4.1, ADR-D3).
//
// Door answers are one item with a version, and every question has its own revision. A save is applied only if, for
// each question it writes, nobody saved that question after the revision the client saw (`baseRevs`); otherwise 409
// with the server's value for just those questions. The item put is conditioned on the item version, so two saves of
// different questions at the same moment both succeed: the loser of the race re-reads and re-checks (at most twice).
// Staff writes are layered (published on `commit`, D-41) only where the request owner may read the content
// (`submitterSees: 'statusAndContent'`); where the owner can never read it, a save is final and committed at once. The
// owner's writes are not layered, and neither are anyone's on a shared requirement, where every save is committed at
// once (D-60, shared.ts). Validation is the shared answers engine's.
import type { FieldErrors } from '@intake/shared/api/common';
import type { SaveDoorAnswersRequest, SaveDoorAnswersResponse } from '@intake/shared/api/doors';
import type { AnswerValue, QuestionId } from '@intake/shared/definitions/types';
import { carriedDescription, carriedValues, effectiveAnswers, sameValue, validateAnswers } from '@intake/shared/engine/answers/index';
import type { DoorAnswersState } from '@intake/shared/engine/doors/index';
import type { AnswerMetaEntry, VisibleAnswer } from '@intake/shared/engine/workflow/index';
import { submitterSeesOf } from '@intake/shared/policy/index';
import type { AuthContext } from '@intake/shared/ports/models';
import { DomainError, invalid } from '../../http/domainError.ts';
import { autoAssignOnSave } from '../review/autoAssign.ts';
import { audienceFor } from '../submissions/access.ts';
import type { AiSaveMark } from '../submissions/saveAnswers.ts';
import { requirementQuestionIds } from './committed.ts';
import type { DoorDeps } from './deps.ts';
import { baseEvent, guardRequirement, withRetry, wrongKind } from './gate.ts';
import { buildScope, type DoorScope } from './scope.ts';
import { ownerAnswerView, ownerValueOf, sharedQuestionIds } from './shared.ts';
import { requirementView } from './view.ts';

export interface SaveDoorAnswersInput extends SaveDoorAnswersRequest {
  /** Set only by the AI decision use-case, never by the HTTP body: marks the saved answers as AI-sourced. */
  ai?: AiSaveMark;
}

const NOT_ON_FORM = 'This question is not part of this requirement. Reload the page.';

/**
 * The revisions and version a caller is told, the same in the save response, the 409 and GET /doors: staff the stored
 * ones, the owner those of the questions they work on (staff typing elsewhere does not move them).
 */
function revisionsFor(actor: AuthContext, scope: DoorScope, state: DoorAnswersState): { answerRevs: Record<QuestionId, number>; answersVersion: number } {
  if (audienceFor(actor, scope.ws) !== 'submitter') return { answerRevs: state.answerRevs, answersVersion: state.version };
  const { answerRevs, answersVersion } = ownerAnswerView({ ...scope, state: { ...scope.state, answers: state } });
  return { answerRevs, answersVersion };
}

export async function saveDoorAnswers(deps: DoorDeps, actor: AuthContext, id: string, input: SaveDoorAnswersInput): Promise<SaveDoorAnswersResponse> {
  return withRetry(deps, id, (scope) => attempt(deps, actor, scope, input), actor);
}

async function attempt(deps: DoorDeps, actor: AuthContext, scope: DoorScope, input: SaveDoorAnswersInput): Promise<SaveDoorAnswersResponse> {
  const { def, ws, state } = scope;
  const cur = state.answers;
  const r = guardRequirement(scope, actor, input.requirementId, 'saveDoorAnswers');
  const allowed = new Set(requirementQuestionIds(def, r));
  if (allowed.size === 0) throw wrongKind('This requirement has no questions to answer.');

  const incoming = Object.entries(input.answers);
  const confirm = [...new Set(input.confirmCarried ?? [])];
  const fieldErrors: FieldErrors = {};
  for (const q of [...incoming.map(([k]) => k), ...confirm]) if (!allowed.has(q)) fieldErrors[q] = [NOT_ON_FORM];
  for (const q of confirm) if (Object.hasOwn(input.answers, q)) fieldErrors[q] = ['Confirm the carried value or type a new answer, not both.'];
  if (Object.keys(fieldErrors).length > 0) throw invalid('Some answers are not part of this requirement.', fieldErrors);

  // Per-question revisions: a write conflicts only with a later save of the SAME question that changed its value.
  const conflicts: Record<QuestionId, unknown> = {};
  // The owner is told only what they may read: staff typing that is not committed yet (D-41) is not theirs to read.
  const ownerReads = audienceFor(actor, ws) === 'submitter';
  const behind = (q: QuestionId): boolean => (cur.answerRevs[q] ?? 0) > (input.baseRevs[q] ?? 0);
  const currentFor = (q: QuestionId): AnswerValue | null => (ownerReads ? (ownerValueOf(cur, q) ?? null) : (cur.answers[q] ?? null));
  for (const [q, v] of incoming) if (behind(q) && !sameValue(currentFor(q) ?? undefined, v === null ? undefined : (v as AnswerValue))) conflicts[q] = currentFor(q);
  for (const q of confirm) if (behind(q)) conflicts[q] = currentFor(q);
  if (Object.keys(conflicts).length > 0) {
    throw new DomainError('CONFLICT', 'Someone else changed some of these answers while you were editing. Choose which answer to keep.', {
      currentVersion: revisionsFor(actor, scope, cur).answersVersion,
      currentAnswers: conflicts,
      entity: 'submission',
    });
  }

  // Apply the typed values.
  const answers: Record<QuestionId, AnswerValue> = { ...cur.answers };
  const changed: QuestionId[] = [];
  for (const [q, v] of incoming) {
    if (v === null) {
      if (q in answers) {
        delete answers[q];
        changed.push(q);
      }
    } else if (!sameValue(answers[q], v as AnswerValue)) {
      answers[q] = v as AnswerValue;
      changed.push(q);
    }
  }

  // Confirm carried-forward values (the engine computes what is carried; nothing is stored until a person confirms).
  const carried = new Map(carriedValues(def, { ...answers, ...ws.answers }, cur.answerMeta).map((c) => [c.targetId, c]));
  for (const q of confirm) {
    const c = carried.get(q);
    if (!c || c.status === 'confirmed') fieldErrors[q] = ['There is nothing to confirm for this question.'];
    else if (c.status === 'suggested') answers[q] = c.suggested as AnswerValue;
  }
  if (Object.keys(fieldErrors).length > 0) throw invalid('Some of these cannot be confirmed.', fieldErrors);

  // Shapes, for the questions sent and confirmed, against the answers as they would stand after the save.
  const problems = validateAnswers(def, { ...answers, ...ws.answers });
  for (const q of [...incoming.map(([k]) => k), ...confirm]) if (problems[q] !== undefined && fieldErrors[q] === undefined) fieldErrors[q] = [problems[q] as string];
  if (Object.keys(fieldErrors).length > 0) throw invalid('Some answers need fixing before they can be saved.', fieldErrors);

  const owner = audienceFor(actor, ws) === 'submitter';
  const now = deps.clock.now();
  const finalOnSave = submitterSeesOf(r) !== 'statusAndContent';
  const pendingToPublish = !owner && (input.commit === true || finalOnSave) ? [...allowed].filter((q) => cur.answerMeta[q]?.pendingPublish === true) : [];
  if (changed.length === 0 && confirm.length === 0 && pendingToPublish.length === 0) {
    return { savedQuestionIds: [], ...revisionsFor(actor, scope, cur), requirement: requirementView(scope, actor, r) };
  }

  const visible: Record<QuestionId, VisibleAnswer> = { ...cur.visibleAnswers };
  const meta: Record<QuestionId, AnswerMetaEntry> = { ...cur.answerMeta };
  const withoutPending = (q: QuestionId): AnswerMetaEntry => {
    const { pendingPublish: _p, ...rest } = meta[q] ?? {};
    void _p;
    return rest;
  };
  const setMeta = (q: QuestionId, entry: AnswerMetaEntry): void => {
    if (Object.keys(entry).length > 0) meta[q] = entry;
    else delete meta[q];
  };
  const publish = (q: QuestionId): void => {
    const value = answers[q];
    if (value === undefined) delete visible[q];
    else visible[q] = { value, publishedAt: now, by: actor.name };
    setMeta(q, withoutPending(q));
  };
  // A save is committed at once when the question is shared (D-60) or staff commit it; otherwise staff typing stays a
  // private draft until committed (D-41). The owner's own save is the value everyone reads.
  const shared = sharedQuestionIds(def);
  // Where the owner can never read the content, there is nothing to hold back: a staff save is final (keyed on the setting, never a type id).
  const commitNow = (q: QuestionId): boolean => shared.has(q) || (!owner && (input.commit === true || finalOnSave));
  for (const q of new Set([...changed.filter(commitNow), ...pendingToPublish])) publish(q);
  for (const q of changed) {
    if (commitNow(q)) continue;
    if (owner) setMeta(q, withoutPending(q));
    else meta[q] = { ...meta[q], pendingPublish: true };
  }

  // Provenance: an AI-saved answer is marked; the owner editing one makes it `edited`; anyone else's change, or
  // clearing it, ends the mark (and what a confirmed carried value recorded).
  for (const q of changed) {
    const current = meta[q];
    if (input.ai !== undefined) meta[q] = { ...current, source: 'ai', aiDecision: input.ai.decision };
    else if (owner && current?.source === 'ai' && answers[q] !== undefined) meta[q] = { ...current, aiDecision: 'edited' };
    else if (current?.source !== undefined) {
      const { source: _s, aiDecision: _i, carriedFrom: _c, carriedDescribeFrom: _d, carriedFromQuestionId: _f, confirmedBy: _b, confirmedAt: _a, ...rest } = current;
      void [_s, _i, _c, _d, _f, _b, _a];
      setMeta(q, rest);
    }
  }

  // Confirming a carried value marks it answered, so it is published at once (staff) and records where it came from.
  const effective = effectiveAnswers(def, { ...answers, ...ws.answers });
  for (const q of confirm) {
    const c = carried.get(q)!;
    const sourceValue = effective[c.sourceId];
    const cf = def.questions.find((x) => x.id === q)?.carryForward;
    const description = cf ? carriedDescription(cf, effective) : '';
    const { carriedDescribeFrom: _d, ...rest } = withoutPending(q);
    void _d;
    meta[q] = {
      ...rest,
      source: 'carriedConfirmed',
      ...(sourceValue !== undefined ? { carriedFrom: sourceValue } : {}),
      ...(description !== '' ? { carriedDescribeFrom: description } : {}),
      carriedFromQuestionId: c.sourceId,
      confirmedBy: actor.name,
      confirmedAt: now,
    };
    const value = answers[q];
    if ((!owner || shared.has(q)) && value !== undefined) visible[q] = { value, publishedAt: now, by: actor.name };
  }

  const answerRevs = { ...cur.answerRevs };
  const saved = [...new Set([...changed, ...confirm])];
  for (const q of saved) answerRevs[q] = (answerRevs[q] ?? 0) + 1;

  // One history event per write. Only ids and counts: no answer text.
  const event = baseEvent(deps, actor, scope, changed.length === 0 && confirm.length > 0 ? 'door.carriedConfirmed' : 'door.answersSaved', r, {
    detail: {
      requirementId: r.id,
      changedQuestionIds: changed,
      ...(confirm.length > 0 ? { carriedQuestionIds: confirm } : {}),
      ...(pendingToPublish.length > 0 ? { publishedQuestionIds: pendingToPublish } : {}),
      // True when this save committed what the staff member typed (they asked to, the answers are final on save, or the question is shared).
      commit: !owner && [...changed, ...pendingToPublish].some(commitNow),
      ...(input.ai !== undefined ? { ai: { ...input.ai } } : {}),
    },
  });
  const next = await deps.doors.putAnswers(scope.agg, { state: { answers, answerMeta: meta, visibleAnswers: visible, answerRevs, version: cur.version }, expectedVersion: cur.version }, [event]);
  // D-77 (6): a reviewer's first save of their domain's answers takes an unassigned review (never the owner's save).
  if (!owner) await autoAssignOnSave(deps, actor, scope, r.domain);
  const fresh = await buildScope(deps, scope, { ...state, answers: next });
  return { savedQuestionIds: saved, ...revisionsFor(actor, fresh, next), requirement: requirementView(fresh, actor, r) };
}
