// POST /api/submissions/{id}/transitions: the one write path for workflow steps. Role and stage rules
// come from `can()` and `applyTransition`; this file adds the version check, the reference number and
// the data a step records.
import type { TransitionRequest, TransitionResponse } from '@intake/shared/api/submissions';
import { GOVERNANCE_BODY_QUESTION_ID } from '@intake/shared/api/review';
import type { Definition } from '@intake/shared/definitions/types';
import { applyTransition, decisionViewIds, evaluateTransition, type InfoRequest, type VisibleAnswer, type WorkflowSubmission } from '@intake/shared/engine/workflow/index';
import type { AuthContext } from '@intake/shared/ports/models';
import { DomainError, invalid } from '../../http/domainError.ts';
import { authorize, fromAggregate, loadSubmission, refusal, toAggregate } from './access.ts';
import { buildResponse, loadDoorScopeFor, type DoorAwareDeps } from './response.ts';
import { SUPPORTED_TRANSITIONS } from './supported.ts';
import { extraBlockReasons } from '../workspace/guards.ts';

export const formatReference = (prefix: string, year: number, sequence: number): string => `${prefix}-${year}-${String(sequence).padStart(4, '0')}`;

export async function runTransition(deps: DoorAwareDeps, actor: AuthContext, id: string, input: TransitionRequest): Promise<TransitionResponse> {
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
  const extra = extraBlockReasons(def, ws, decision.transition);
  if (extra.length > 0) throw refusal({ code: 'REQUIREMENT_UNMET', reasons: extra });

  if (input.askedQuestionIds !== undefined) {
    const known = new Set(def.questions.map((q) => q.id));
    const bad = input.askedQuestionIds.filter((q) => !known.has(q));
    if (bad.length > 0) throw invalid('Some of the questions you picked do not exist.', { askedQuestionIds: bad.map((q) => `"${q}" is not a question in this request type.`) });
  }

  const governanceBodyId = input.transitionId === 'toGovernance' ? governanceBodyFor(def, input.governanceBodyId) : rejectBody(input.governanceBodyId);

  const now = deps.clock.now();
  // The number is taken only once the step is certain to be allowed, so refused steps burn none.
  let reference: string | undefined;
  if (decision.transition.effects?.includes('assignReference') && ws.reference === undefined) {
    const entry = await deps.definitions.getCatalogEntry(ws.typeId);
    if (!entry) throw new Error(`catalog entry ${ws.typeId} is missing`);
    const year = new Date(now).getUTCFullYear();
    reference = formatReference(entry.referencePrefix, year, await deps.submissionWriter.nextReferenceSequence(ws.typeId, year));
  }

  // The first request that leaves the draft stage fixes the type's code (D-50). Marked before the commit: a refused commit
  // leaves a harmless mark, whereas marking after could let an admin change the code in between.
  const leavesDraft = def.workflow.stages.find((s) => s.id === ws.stage)?.kind === 'draft' && decision.transition.to !== ws.stage;
  if (decision.transition.effects?.includes('assignReference') || leavesDraft) await deps.definitionStore.markFirstRequest(ws.typeId, now);

  const applied = applyTransition(def, ws, actor, input.transitionId, { reason: input.reason }, { now, eventId: deps.ids.ulid(), ...(reference !== undefined ? { reference } : {}) }, doors?.input, doors?.options);
  if (!applied.ok) throw refusal(applied);

  let next: WorkflowSubmission = applied.submission;
  if (input.transitionId === 'requestInfo') {
    const info: InfoRequest = { message: (input.reason ?? '').trim(), askedQuestionIds: input.askedQuestionIds ?? [], followUpIds: [], by: { oid: actor.oid, name: actor.name }, at: now };
    next = { ...next, infoRequest: info };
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
  } else if (input.transitionId === 'respondInfo') {
    next = { ...next, followUps: next.followUps.map((f) => (f.status === 'sent' ? { ...f, status: 'answered' as const } : f)) };
  }

  // A stale write throws ConflictError; the pipeline answers it with 409 and the current version.
  const event = governanceBodyId !== undefined ? { ...applied.event, detail: { ...applied.event.detail, governanceBodyId } } : applied.event;
  // `flagCount`: a misroute flag raised after this request was loaded (the engine checked for open flags on that state) fails the commit.
  const committedAgg = await deps.submissionWriter.commit(toAggregate(next), ws.version, [event], [], [], { flagCount: flags.length });
  const loaded = await fromAggregate(deps, committedAgg, flags);
  return {
    transitionId: input.transitionId,
    fromStage: ws.stage,
    toStage: loaded.ws.stage,
    ...(loaded.ws.reference !== undefined ? { reference: loaded.ws.reference } : {}),
    submission: await buildResponse(deps, actor, loaded),
  };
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
