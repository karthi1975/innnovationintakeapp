// POST /api/submissions/{id}/transitions: the one write path for workflow steps. Role and stage rules
// come from `can()` and `applyTransition`; this file adds the version check, the reference number and
// the data a step records.
import type { TransitionRequest, TransitionResponse } from '@intake/shared/api/submissions';
import { GOVERNANCE_BODY_QUESTION_ID } from '@intake/shared/api/review';
import { INFO_RESPONSE_VIEW_ID } from '@intake/shared/definitions/seed/index';
import type { Definition } from '@intake/shared/definitions/types';
import { resolveVisibility } from '@intake/shared/engine/answers/index';
import { presentChecks } from '@intake/shared/engine/checks/index';
import type { SuggestionStore } from '@intake/shared/ports/ai';
import { isChecksTask } from '../../ai/tasks/aiChecks.ts';
import {
  applyTransition,
  decisionViewIds,
  evaluateTransition,
  type CheckKept,
  type InfoRequest,
  type TransitionUndoSnapshot,
  type VisibleAnswer,
  type WorkflowSubmission,
} from '@intake/shared/engine/workflow/index';
import type { AuthContext, HistoryEvent } from '@intake/shared/ports/models';
import { ConflictError } from '@intake/shared/ports/errors';
import { DomainError, invalid } from '../../http/domainError.ts';
import { authorize, fromAggregate, loadSubmission, refusal, toAggregate } from './access.ts';
import { buildResponse, loadDoorScopeFor, storedChecksFor, type DoorAwareDeps } from './response.ts';
import { SUPPORTED_TRANSITIONS } from './supported.ts';
import { loadSponsorFacts, sponsorBlockReasons, sponsorDepsOf } from './sponsorFacts.ts';
import { extraBlockReasons } from '../workspace/guards.ts';
import type { IndexQueueParts } from '../retrieval/deps.ts';
import { queueIndexJob } from '../retrieval/indexRequest.ts';
import { queueRoutingAddsJob } from '../ai/routingAddsJob.ts';

/** A submit proposes a reference number again when another request took it first; this bounds the retries. */
const MAX_NUMBER_ATTEMPTS = 25;

export const formatReference = (prefix: string, year: number, sequence: number): string => `${prefix}-${year}-${String(sequence).padStart(4, '0')}`;

export async function runTransition(
  deps: DoorAwareDeps & IndexQueueParts & { aiSuggestions?: SuggestionStore },
  actor: AuthContext,
  id: string,
  input: TransitionRequest,
): Promise<TransitionResponse> {
  const loadedSub = await loadSubmission(deps, id);
  const { ws, def, flags } = loadedSub;
  const doors = await loadDoorScopeFor(deps, loadedSub);

  // Who: a person with no step on this request at all is refused first; then this particular step.
  authorize('transition', actor, { def, submission: ws });
  if (!def.workflow.transitions.some((t) => t.id === input.transitionId)) {
    throw invalid('That step does not exist.', { transitionId: ['That step is not part of this request type. Reload the page.'] });
  }
  authorize('transition', actor, { def, submission: ws, transitionId: input.transitionId });
  if (!SUPPORTED_TRANSITIONS.includes(input.transitionId)) {
    throw new DomainError('UNPROCESSABLE', 'That step is not available from this screen yet.');
  }
  if (ws.version !== input.expectedVersion) {
    throw new DomainError('CONFLICT', 'This request changed since you loaded it. Reload and try again.', { currentVersion: ws.version, entity: 'submission' });
  }

  const decision = evaluateTransition(def, ws, actor, input.transitionId, { reason: input.reason }, doors?.input, doors?.options);
  if (!decision.allowed) throw refusal(decision);
  // Opening domain review also needs the routing the BA confirmed to still match the answers (ARCH, T13).
  // Leaving a draft also needs the sponsor on the approved list. Decided by the stage kind; other steps are never checked.
  const sponsorReasons = sponsorBlockReasons(def, ws, decision.transition, await loadSponsorFacts(sponsorDepsOf(deps), def));
  const extra = [...extraBlockReasons(def, ws, decision.transition), ...sponsorReasons];
  if (extra.length > 0) throw refusal({ code: 'REQUIREMENT_UNMET', reasons: extra });

  if (input.askedQuestionIds !== undefined) {
    const known = new Set(def.questions.map((q) => q.id));
    const bad = input.askedQuestionIds.filter((q) => !known.has(q));
    if (bad.length > 0) throw invalid('Some of the questions you picked do not exist.', { askedQuestionIds: bad.map((q) => `"${q}" is not a question in this request type.`) });
  }

  // The follow-up questions the analyst sends with "ask for more information" (T23). Only approved ones can be sent (D-44).
  const followUpIds = input.transitionId === 'requestInfo' ? sendableFollowUps(ws, input.followUpIds) : rejectFollowUps(input.followUpIds);

  const governanceBodyId = input.transitionId === 'toGovernance' ? governanceBodyFor(def, input.governanceBodyId) : rejectBody(input.governanceBodyId);

  const now = deps.clock.now();
  // Check before Send (ARCH-ai-assistance 2.2, D-74): only on `submit`, only for a definition whose questions carry cues.
  const keptChecks = input.transitionId === 'submit' ? await keptChecksFor(deps.aiSuggestions, def, ws, input.keptChecks, now) : undefined;
  // The number is only proposed here (the one after the last handed out). The commit hands it out in the SAME transaction
  // that stores it, and only if no other request took it first, so a step that is refused or loses a race burns none.
  // If another request took the number first, the next one is proposed and the step is applied again.
  const numbering = decision.transition.effects?.includes('assignReference') === true && ws.reference === undefined;
  const entry = numbering ? await deps.definitions.getCatalogEntry(ws.typeId) : null;
  if (numbering && !entry) throw new Error(`catalog entry ${ws.typeId} is missing`);
  const year = new Date(now).getUTCFullYear();

  // The first request that leaves the draft stage fixes the type's code (D-50). Marked before the commit: a refused commit
  // leaves a harmless mark, whereas marking after could let an admin change the code in between.
  const leavesDraft = def.workflow.stages.find((s) => s.id === ws.stage)?.kind === 'draft' && decision.transition.to !== ws.stage;
  if (decision.transition.effects?.includes('assignReference') || leavesDraft) await deps.definitionStore.markFirstRequest(ws.typeId, now);

  const tryOnce = async (
    reference: string | undefined,
    guard: { typeId: string; year: number; sequence: number } | undefined,
  ): Promise<Awaited<ReturnType<typeof deps.submissionWriter.commit>> | 'numberTaken'> => {
    try {
      const applied = applyTransition(
        def,
        ws,
        actor,
        input.transitionId,
        { reason: input.reason },
        { now, eventId: deps.ids.ulid(), ...(reference !== undefined ? { reference } : {}) },
        doors?.input,
        doors?.options,
      );
      if (!applied.ok) throw refusal(applied);

      let next: WorkflowSubmission = applied.submission;
      let infoReply: TransitionUndoSnapshot['infoReply'];
      if (input.transitionId === 'requestInfo') {
        const info: InfoRequest = {
          message: (input.reason ?? '').trim(),
          askedQuestionIds: input.askedQuestionIds ?? [],
          followUpIds,
          by: { oid: actor.oid, name: actor.name },
          at: now,
        };
        // The sent follow-ups are now the submitter's to answer; the answer is stored under `fu.<id>` and the definition's version is untouched.
        // Each round has its own reply: what was answered to the earlier round (the reply to "info.response") is not carried into this one.
        // The form's own answers stay: a question asked again shows its answer.
        // The removed reply is kept on this step's event (with its meta), so it is not lost and Undo can put it back.
        const reply = new Set(def.views.find((v) => v.id === INFO_RESPONSE_VIEW_ID)?.questionIds ?? []);
        const answers = Object.fromEntries(Object.entries(next.answers).filter(([q]) => !reply.has(q)));
        const gone = Object.fromEntries(Object.entries(next.answers).filter(([q]) => reply.has(q)));
        const goneMeta = Object.fromEntries(Object.entries(next.answerMeta ?? {}).filter(([q]) => reply.has(q)));
        const meta = Object.fromEntries(Object.entries(next.answerMeta ?? {}).filter(([q]) => !reply.has(q)));
        if (Object.keys(gone).length > 0) infoReply = { answers: gone, ...(Object.keys(goneMeta).length > 0 ? { meta: goneMeta } : {}) };
        next = {
          ...next,
          answers,
          ...(next.answerMeta !== undefined ? { answerMeta: meta } : {}),
          infoRequest: info,
          followUps: next.followUps.map((f) => (followUpIds.includes(f.id) ? { ...f, status: 'sent' as const, sentAt: now } : f)),
        };
      } else if (input.transitionId === 'disqualify') {
        next = { ...next, disqualification: { reason: (input.reason ?? '').trim(), by: { oid: actor.oid, name: actor.name }, at: now } };
      } else if (input.transitionId === 'toGovernance' && governanceBodyId !== undefined) {
        // The body is the first answer of the governance form; the BA's other answers are saved there (D-4).
        next = { ...next, answers: { ...next.answers, [GOVERNANCE_BODY_QUESTION_ID]: governanceBodyId } };
      } else if (input.transitionId === 'recordDecision') {
        next = publishDecision(def, next, actor.name, now);
      } else if (input.transitionId === 'reopen') {
        // A request taken out of "not taken forward" no longer carries that reason; the history keeps it.
        const { disqualification: _gone, ...rest } = next;
        void _gone;
        next = rest as WorkflowSubmission;
      } else if (input.transitionId === 'submit' && def.workflow.routingConfirmation === 'none') {
        // Sending: answers kept by a question that is no longer shown (its parent answer changed) are dropped, so the record
        // holds only what the requester can see. Other definitions keep their answers as they are.
        const { visible } = resolveVisibility(def, next.answers);
        const known = new Set(def.questions.map((q) => q.id));
        next = { ...next, answers: Object.fromEntries(Object.entries(next.answers).filter(([q]) => !known.has(q) || visible.has(q))) };
      } else if (input.transitionId === 'respondInfo') {
        next = { ...next, followUps: next.followUps.map((f) => (f.status === 'sent' ? { ...f, status: 'answered' as const } : f)) };
      }

      if (keptChecks !== undefined) next = withKeptChecks(next, keptChecks, now);

      // A stale write throws ConflictError; the pipeline answers it with 409 and the current version.
      const detail = {
        ...applied.event.detail,
        ...(governanceBodyId !== undefined ? { governanceBodyId } : {}),
        // The reply this step removed, written in the same commit as the step.
        ...(infoReply !== undefined ? { before: { ...(applied.event.detail as { before?: TransitionUndoSnapshot } | undefined)?.before, infoReply } } : {}),
      };
      const event = governanceBodyId !== undefined || infoReply !== undefined ? { ...applied.event, detail } : applied.event;
      // One staff-only entry per kept check (ARCH-ai-assistance 2.2, 4.5): question id and phrase only, never an answer or a quote.
      const keptEvents: HistoryEvent[] = (keptChecks ?? []).map((k) => ({
        id: deps.ids.ulid(),
        submissionId: ws.id,
        typeId: ws.typeId,
        at: now,
        actor: { oid: actor.oid, name: actor.name },
        action: 'routing.checkKept',
        visibility: 'staff',
        detail: { questionId: k.questionId, phrase: k.phrase, raisedBy: k.raisedBy ?? 'words' },
      }));
      // `flagCount`: a misroute flag raised after this request was loaded (the engine checked for open flags on that state) fails the commit.
      return await deps.submissionWriter.commit(toAggregate(next), ws.version, [event, ...keptEvents], [], [], { flagCount: flags.length, ...(guard ? { reference: guard } : {}) });
    } catch (error) {
      // The root is unchanged (no `currentVersion`) but the counter moved: another request took this number first.
      if (
        guard !== undefined &&
        error instanceof ConflictError &&
        error.currentVersion === undefined &&
        (await deps.submissionWriter.currentReferenceSequence(ws.typeId, guard.year)) >= guard.sequence
      )
        return 'numberTaken';
      throw error;
    }
  };
  let committedAgg: Awaited<ReturnType<typeof tryOnce>> = 'numberTaken';
  for (let attempt = 0; committedAgg === 'numberTaken'; attempt += 1) {
    if (attempt > MAX_NUMBER_ATTEMPTS) throw new DomainError('CONFLICT', 'Many requests are being submitted at once. Try again.', { entity: 'submission' });
    const last = numbering ? await deps.submissionWriter.currentReferenceSequence(ws.typeId, year) : 0;
    committedAgg = numbering
      ? await tryOnce(formatReference(entry!.referencePrefix, year, last + 1), { typeId: ws.typeId, year, sequence: last + 1 })
      : await tryOnce(undefined, undefined);
  }
  const loaded = await fromAggregate(deps, committedAgg, flags);
  // Similar-request index (ADR-A7): queued after the commit, never waited on and never a cause of failure. Drafts and definitions
  // without a requests corpus queue nothing. A later stage refreshes the entry's stage and domains (the job's hash check skips the vector).
  await queueIndexJob(deps, actor.oid, ws.id, loaded.def, loaded.ws.stage);
  // AI adds of IT domains (ADR-RA4): the same pattern, queued after the commit when the definition has the task and `runAfter` names this
  // step (Send, or the reply to "more information"). Never waited on, never a cause of failure; a definition without the task queues nothing.
  await queueRoutingAddsJob(deps, actor.oid, ws.id, loaded.def, input.transitionId);
  return {
    transitionId: input.transitionId,
    fromStage: ws.stage,
    toStage: loaded.ws.stage,
    ...(loaded.ws.reference !== undefined ? { reference: loaded.ws.reference } : {}),
    submission: await buildResponse(deps, actor, loaded),
  };
}

/**
 * The server's own run of the checks on the saved answers, whatever the browser showed: the word checks, plus the AI checks
 * already stored for this request that still stand (same description, same answer; see `presentChecks`). The server never calls the
 * AI here: an AI check that was not run, failed or is still running is simply not there. Every check present must be listed in
 * `keptChecks` (the requester kept the answer); one that no longer exists needs nothing. Returns what to store, or undefined for a
 * definition with neither cues nor AI checks (that behaves exactly as before). A word check's quote is not stored (`answerChecks`
 * recomputes it); an AI check's quote is, because only the AI run can find it again.
 */
async function keptChecksFor(
  store: SuggestionStore | undefined,
  def: Definition,
  ws: WorkflowSubmission,
  listed: TransitionRequest['keptChecks'],
  now: string,
): Promise<CheckKept[] | undefined> {
  const asksAi = isChecksTask(def.aiTasks.find((c) => c.kind === 'prefill'));
  if (!asksAi && !def.questions.some((q) => q.cues !== undefined)) return undefined;
  const stored = await storedChecksFor(store, def, ws);
  const present = presentChecks(def, ws.answers, stored);
  const isListed = (c: { questionId: string; phrase: string }): boolean => (listed ?? []).some((k) => k.questionId === c.questionId && k.phrase === c.phrase);
  const left = present.filter((c) => !isListed(c));
  if (left.length > 0) {
    const fieldErrors = Object.fromEntries(left.map((c) => [c.questionId, ['Change your answer, or choose to keep it.']]));
    throw new DomainError('CHECKS_UNANSWERED', left.length === 1 ? '1 answer still needs a check before you send.' : `${left.length} answers still need a check before you send.`, {
      fieldErrors,
    });
  }
  return present.map((c) => ({
    questionId: c.questionId,
    phrase: c.phrase,
    answer: c.answer,
    at: now,
    ...(c.raisedBy === 'ai' ? { raisedBy: 'ai' as const, quote: c.quote } : {}),
  }));
}

/** Writes (or clears, on a new send) the kept checks on the routing record. Staff see them; the requester's view never carries them. */
function withKeptChecks(ws: WorkflowSubmission, kept: CheckKept[], now: string): WorkflowSubmission {
  if (ws.routing === undefined && kept.length === 0) return ws;
  const { checkKept: _old, ...base } = ws.routing ?? { results: [], computedAt: now };
  void _old;
  return { ...ws, routing: kept.length > 0 ? { ...base, checkKept: kept } : base };
}

/** The body the BA picked, checked against the options of the governance body question (D-4). */
function governanceBodyFor(def: Definition, picked: string | undefined): string | undefined {
  const q = def.questions.find((x) => x.id === GOVERNANCE_BODY_QUESTION_ID);
  if (!q) return undefined;
  const options = q.options ?? [];
  if (picked === undefined || picked.trim() === '') {
    throw invalid('Pick the governance body.', { governanceBodyId: [`Choose who decides: ${options.map((o) => o.label).join(', ')}.`] });
  }
  if (!options.some((o) => o.id === picked)) {
    throw invalid('That governance body does not exist.', { governanceBodyId: [`Choose one of: ${options.map((o) => o.label).join(', ')}.`] });
  }
  return picked;
}

/** The ids of approved follow-ups to send: each must exist and still be approved (not sent, answered or withdrawn); repeats count once. */
function sendableFollowUps(ws: Pick<WorkflowSubmission, 'followUps'>, ids: readonly string[] | undefined): string[] {
  const unique = [...new Set(ids ?? [])];
  const bad = unique.filter((id) => ws.followUps.find((f) => f.id === id)?.status !== 'approved');
  if (bad.length > 0)
    throw invalid('Some of the follow-up questions cannot be sent.', { followUpIds: bad.map((id) => `"${id}" is not an approved follow-up question waiting to be sent.`) });
  return unique;
}

function rejectFollowUps(ids: readonly string[] | undefined): string[] {
  if (ids !== undefined && ids.length > 0) throw invalid('Follow-up questions only go with "Ask for more information".', { followUpIds: ['Leave this out for any other step.'] });
  return [];
}

function rejectBody(picked: string | undefined): undefined {
  if (picked !== undefined) throw invalid('A governance body only goes with "Send to governance".', { governanceBodyId: ['Leave this out for any other step.'] });
  return undefined;
}

/**
 * The decision is shared with the submitter once it is recorded (D-10): the answers of the decision form become
 * visible then, not before (a BA's typing stays private until committed, D-41).
 */
function publishDecision(def: Definition, ws: WorkflowSubmission, by: string, now: string): WorkflowSubmission {
  const ids = new Set(def.views.filter((v) => decisionViewIds(def).includes(v.id)).flatMap((v) => v.questionIds));
  const visible: Record<string, VisibleAnswer> = { ...ws.visibleAnswers };
  const meta = { ...ws.answerMeta };
  for (const q of ids) {
    const value = ws.answers[q];
    if (value === undefined) delete visible[q];
    else visible[q] = { value, publishedAt: now, by };
    const { pendingPublish: _p, ...rest } = meta[q] ?? {};
    void _p;
    if (Object.keys(rest).length > 0) meta[q] = rest;
    else delete meta[q];
  }
  const { answerMeta: _old, ...base } = ws;
  void _old;
  return { ...base, visibleAnswers: visible, ...(Object.keys(meta).length > 0 ? { answerMeta: meta } : {}) };
}
