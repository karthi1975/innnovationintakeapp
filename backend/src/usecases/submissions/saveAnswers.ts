// PATCH /api/submissions/{id}/answers: partial, validated, conditional on the version the client sent.
// Who may edit which view in which stage is `can('saveAnswers')`; shapes are the shared answers engine's.
import type { FieldErrors } from '@intake/shared/api/common';
import type { SaveAnswersRequest, SaveAnswersResponse } from '@intake/shared/api/submissions';
import type { AiTaskKind, AnswerValue, QuestionId } from '@intake/shared/definitions/types';
import { resolveVisibility, sameValue, validateAnswers } from '@intake/shared/engine/answers/index';
import type { AnswerMetaEntry, VisibleAnswer, WorkflowSubmission } from '@intake/shared/engine/workflow/index';
import { ConflictError } from '@intake/shared/ports/errors';
import type { AuthContext, HistoryEvent } from '@intake/shared/ports/models';
import { DomainError, invalid, notFound } from '../../http/domainError.ts';
import { authorize, loadSubmission, toAggregate } from './access.ts';
import { assertSameAsk, assertSameAskNow } from './answersAsk.ts';
import type { SubmissionDeps } from './deps.ts';
import { loadDoorScopeFor, storedChecksFor, transitionActions, type DoorAwareDeps } from './response.ts';
import { loadSponsorFacts, resolveSponsorAnswers, sponsorDepsOf } from './sponsorFacts.ts';
import { TITLE_QUESTION_ID, UNTITLED } from './supported.ts';
import type { IndexQueueParts } from '../retrieval/deps.ts';
import { queueIndexJob, touchesIndexedFields } from '../retrieval/indexRequest.ts';

/** Set only by the AI decision use-case, never by the HTTP body: marks the saved answers as AI-sourced. */
export interface AiSaveMark {
  suggestionId: string;
  jobId: string;
  task: AiTaskKind;
  decision: 'accepted' | 'edited';
}

export interface SaveAnswersInput extends Omit<SaveAnswersRequest, 'answers'> {
  /** Values arrive as unchecked JSON; this use-case validates them. */
  answers: Record<QuestionId, unknown>;
  ai?: AiSaveMark;
}

const NOT_ON_FORM = 'This question is not part of this form. Reload the page.';
const isFollowUpOpen = (status: string): boolean => status === 'sent' || status === 'answered';

/** 409 for a stale write (or QUESTION_CHANGED, when that is what changed): the current version and the server's value for each sent question that differs. */
async function staleError(deps: SubmissionDeps, id: string, input: Pick<SaveAnswersInput, 'answers' | 'answersAskAt'>): Promise<DomainError> {
  await assertSameAskNow(deps, id, input.answersAskAt, 'saved');
  const fresh = await deps.submissionReader.load(id);
  if (!fresh) return notFound('That request was not found.');
  const currentAnswers: Record<QuestionId, AnswerValue | null> = {};
  for (const [q, mine] of Object.entries(input.answers)) {
    const theirs = fresh.answers[q];
    if (!sameValue(theirs, mine === null ? undefined : (mine as AnswerValue))) currentAnswers[q] = theirs ?? null;
  }
  return new DomainError('CONFLICT', 'Someone else changed this request while you were editing. Choose which answer to keep.', {
    currentVersion: fresh.version,
    currentAnswers,
    entity: 'submission',
  });
}

/** The request's title follows its title answer (`UNTITLED` when that answer is cleared); other changes leave it. */
export function titleAfter(ws: Pick<WorkflowSubmission, 'title'>, answers: Record<QuestionId, AnswerValue>, changed: readonly QuestionId[]): string {
  if (!changed.includes(TITLE_QUESTION_ID)) return ws.title;
  const answer = answers[TITLE_QUESTION_ID];
  return typeof answer === 'string' && answer.trim() !== '' ? answer.trim() : UNTITLED;
}

export async function saveAnswers(deps: DoorAwareDeps & IndexQueueParts, actor: AuthContext, id: string, input: SaveAnswersInput): Promise<SaveAnswersResponse> {
  const loaded = await loadSubmission(deps, id);
  const { ws, def } = loaded;

  const owner = ws.submitter.oid === actor.oid;

  // 1. Who: a stranger is refused before anything about the request is revealed. The owner of a question that is gone is told so first,
  // before the stage and the version: their page is an old one.
  if (owner) assertSameAsk(ws, input.answersAskAt, 'saved');
  authorize('saveAnswers', actor, { def, submission: ws, ...(input.reason !== undefined ? { reason: input.reason } : {}) });
  assertSameAsk(ws, input.answersAskAt, 'saved');
  const view = def.views.find((v) => v.id === input.viewId);
  if (!view) throw invalid('That form does not exist.', { viewId: ['That form does not exist in this request type. Reload the page.'] });
  // 2. Which view in which stage.
  authorize('saveAnswers', actor, { def, submission: ws, viewId: input.viewId, ...(input.reason !== undefined ? { reason: input.reason } : {}) });
  // 3. The version the client saw.
  if (ws.version !== input.expectedVersion) throw await staleError(deps, id, input);

  // 4. Shapes. Only sent questions are checked, against the answers as they would stand after the save.
  const allowed = new Set<string>(view.questionIds);
  if (owner) for (const f of ws.followUps) if (isFollowUpOpen(f.status)) allowed.add(f.id);
  const offered = Object.entries(input.answers);
  const fieldErrors: FieldErrors = {};
  for (const [q] of offered) if (!allowed.has(q)) fieldErrors[q] = [NOT_ON_FORM];
  const after: Record<QuestionId, AnswerValue | undefined> = { ...ws.answers };
  for (const [q, v] of offered) after[q] = v === null ? undefined : (v as AnswerValue);
  // Where the requester's own answers route the request, an answer to a question that is not shown (its visibility
  // condition is false once this save is applied) is not kept: a value must never outlive the question that asked for it.
  // Clearing (`null`) is always allowed. Other definitions keep their behaviour.
  const visible = def.workflow.routingConfirmation === 'none' ? resolveVisibility(def, after).visible : undefined;
  const isHidden = (q: QuestionId, v: unknown): boolean => visible !== undefined && v !== null && def.questions.some((x) => x.id === q) && !visible.has(q);
  const sent = offered.filter(([q, v]) => !isHidden(q, v));
  const problems = validateAnswers(def, after, ws.followUps);
  for (const [q] of sent) {
    const message = problems[q];
    if (message !== undefined && fieldErrors[q] === undefined) fieldErrors[q] = [message];
  }
  // The approved list: a chosen sponsor is rebuilt from its record; an inactive or unlisted one is a field error (ARCH-approved-sponsors 3.3).
  const resolved = await resolveSponsorAnswers(def, sent, ws.answers, sponsorDepsOf(deps));
  for (const [q, message] of Object.entries(resolved.errors)) if (fieldErrors[q] === undefined) fieldErrors[q] = [message];
  const incoming = resolved.entries;
  if (Object.keys(fieldErrors).length > 0) throw invalid('Some answers need fixing before they can be saved.', fieldErrors);

  // 5. Apply.
  const now = deps.clock.now();
  const answers: Record<QuestionId, AnswerValue> = { ...ws.answers };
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
  // "Mark answered" (commit) publishes what the BA already saved privately, even when no value differs (B1).
  const pendingToPublish = !owner && input.commit === true ? [...new Set([...view.questionIds, ...incoming.map(([q]) => q)])].filter((q) => ws.answerMeta?.[q]?.pendingPublish === true) : [];
  const facts = await loadSponsorFacts(sponsorDepsOf(deps), def);
  // The steps as the request itself offers them (`buildResponse`), door requirements included.
  const actionsOf = async (s: WorkflowSubmission) => transitionActions(def, s, actor, await loadDoorScopeFor(deps, { ...loaded, ws: s }), facts, await storedChecksFor(deps.aiSuggestions, def, s));
  // An "edited" AI decision records its mark even when the saved value did not change: the person pressed "Edit" and kept the
  // suggestion's words, and the answer must still read "edited" after a reload. (Accepting a suggestion that equals the typed
  // answer stays a no-op, as before.)
  const aiMark = input.ai?.decision === 'edited' ? input.ai : undefined;
  const toMark = aiMark === undefined ? [] : incoming.filter(([q, v]) => v !== null && !(ws.answerMeta?.[q]?.source === 'ai' && ws.answerMeta[q]?.aiDecision === aiMark.decision)).map(([q]) => q);
  if (changed.length === 0 && pendingToPublish.length === 0 && toMark.length === 0) return { version: ws.version, updatedAt: ws.updatedAt, savedQuestionIds: [], title: ws.title, actions: await actionsOf(ws) };

  // The owner's own answers are not layered. Staff typing stays private until committed (D-41).
  let visibleAnswers = ws.visibleAnswers;
  let answerMeta = ws.answerMeta;
  if (!owner) {
    const visible: Record<QuestionId, VisibleAnswer> = { ...ws.visibleAnswers };
    const meta: Record<QuestionId, AnswerMetaEntry> = { ...ws.answerMeta };
    const publish = (q: QuestionId): void => {
      const value = answers[q];
      if (value === undefined) delete visible[q];
      else visible[q] = { value, publishedAt: now, by: actor.name };
      const { pendingPublish: _p, ...rest } = meta[q] ?? {};
      void _p;
      if (Object.keys(rest).length > 0) meta[q] = rest;
      else delete meta[q];
    };
    if (input.commit === true) {
      for (const q of new Set([...changed, ...view.questionIds.filter((x) => meta[x]?.pendingPublish === true)])) publish(q);
    } else {
      for (const q of changed) meta[q] = { ...meta[q], pendingPublish: true };
    }
    visibleAnswers = visible;
    answerMeta = meta;
  }

  // Provenance (survives a reload): an AI-saved answer is marked `source: 'ai'` with whether the person kept the
  // suggestion (`accepted`) or saved their own wording (`edited`). The owner changing such an answer by hand makes it
  // `edited`, since it is still the AI's starting point. Anyone else's change, or clearing the answer, ends the mark
  // (and what a confirmed carried-forward value recorded).
  {
    const marked: Record<QuestionId, AnswerMetaEntry> = { ...answerMeta };
    for (const q of new Set([...changed, ...toMark])) {
      const current = marked[q];
      if (input.ai !== undefined) marked[q] = { ...current, source: 'ai', aiDecision: input.ai.decision };
      else if (owner && current?.source === 'ai' && answers[q] !== undefined) marked[q] = { ...current, aiDecision: 'edited' };
      else if (current?.source !== undefined) {
        const { source: _s, aiDecision: _i, carriedFrom: _c, carriedDescribeFrom: _d, carriedFromQuestionId: _f, confirmedBy: _b, confirmedAt: _a, ...rest } = current;
        void [_s, _i, _c, _d, _f, _b, _a];
        if (Object.keys(rest).length > 0) marked[q] = rest;
        else delete marked[q];
      }
    }
    answerMeta = Object.keys(marked).length > 0 ? marked : undefined;
  }

  const title = titleAfter(ws, answers, changed);
  const { answerMeta: _old, ...base } = ws;
  void _old;
  const next: WorkflowSubmission = { ...base, answers, visibleAnswers, ...(answerMeta && Object.keys(answerMeta).length > 0 ? { answerMeta } : {}), title, updatedAt: now };
  const reason = input.reason?.trim();
  const event: HistoryEvent = {
    id: deps.ids.ulid(),
    submissionId: ws.id,
    typeId: ws.typeId,
    at: now,
    actor: { oid: actor.oid, name: actor.name },
    action: 'answersSaved',
    ...(reason ? { reason } : {}),
    visibility: 'staff',
    detail: { viewId: input.viewId, changedQuestionIds: changed, ...(pendingToPublish.length > 0 ? { publishedQuestionIds: pendingToPublish } : {}), commit: input.commit === true, ...(input.ai !== undefined ? { ai: { ...input.ai } } : {}) },
  };
  // Read before the save: a read that fails afterwards would report a saved answer as not saved.
  const actions = await actionsOf(next);
  try {
    const committed = await deps.submissionWriter.commit(toAggregate(next), ws.version, [event]);
    // Similar-request index (ADR-A7): an indexed field changed after Send. Best effort; a draft is never indexed.
    if (touchesIndexedFields(def, changed)) await queueIndexJob(deps, actor.oid, ws.id, def, ws.stage);
    return { version: committed.version, updatedAt: now, savedQuestionIds: [...new Set([...changed, ...pendingToPublish])], title, actions };
  } catch (error) {
    if (error instanceof ConflictError) throw await staleError(deps, id, input);
    throw error;
  }
}
