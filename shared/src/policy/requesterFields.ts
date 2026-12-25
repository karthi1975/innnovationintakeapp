// What a requester reads about governance, and the short facts of a row on their Home (ARCH-all-screens ADR-S8, D-100). Pure.
// Beside project.ts: `projectForSubmitter` asks the first two functions, and a row is built only from the view that projection
// made, so the list can never hold more than the request page does. Everything is copied field by field.
import type { SubmissionListItem } from '../api/submissions.ts';
import { GOVERNANCE_BODY_QUESTION_ID, GOVERNANCE_DECISION_QUESTION_ID } from '../api/review.ts';
import type { AnswerValue, Definition, QuestionId, Stage } from '../definitions/types.ts';
import type { DoorsInput } from '../engine/doors/types.ts';
import { domainStates, signOffIsCurrent, type DomainStateName } from '../engine/progress/domainStates.ts';
import { signOffHash } from '../engine/workflow/signoff.ts';
import { decisionViewIds } from '../engine/workflow/state.ts';
import type { DomainReviewState, WorkflowEngineDef, WorkflowSubmission } from '../engine/workflow/types.ts';
import type { HistoryEvent } from '../ports/models.ts';
import type { SubmitterView } from './project.ts';

const DECISION_DATE_QUESTION_ID = 'gov.date';

type Flow = Pick<WorkflowEngineDef, 'workflow'>;

/** The steps that record the governance decision: the ones that need its form complete. */
function decisionTransitions(def: Flow): Definition['workflow']['transitions'] {
  const views = new Set(decisionViewIds(def));
  return def.workflow.transitions.filter((t) => t.requires.some((r) => 'viewComplete' in r && views.has(r.viewComplete)));
}

/** Whether the decision is recorded from this stage: the request is with a governance body. */
export const isGovernanceStage = (def: Flow, stageId: string): boolean => decisionTransitions(def).some((t) => t.from.includes(stageId));

/** Whether recording the decision ends in this stage. */
export const isDecidedStage = (def: Flow, stageId: string): boolean => decisionTransitions(def).some((t) => t.to === stageId);

/** Whether a request in this stage waits on the person who sent it: a draft, or one that was asked for more. */
export const waitsOnOwner = (stage: Pick<Stage, 'kind' | 'owner'> | undefined): boolean => stage !== undefined && stage.kind !== 'terminal' && stage.owner === 'submitter';

/** The questions the requester answers, whoever saved them last: their stored value is always the requester's to read. */
export function ownQuestionIds(def: Pick<Definition, 'workflow' | 'views'>): Set<QuestionId> {
  const views = new Set(def.workflow.stages.flatMap((s) => s.editable.filter((e) => e.roles.includes('submitter')).map((e) => e.viewId)));
  return new Set(def.views.filter((v) => views.has(v.id)).flatMap((v) => v.questionIds));
}

type Layered = Pick<WorkflowSubmission, 'answers' | 'visibleAnswers' | 'answerMeta'>;

/** The answers with each private one (saved by staff, not marked answered: D-41) as it was last shared, or gone if it never was. */
function lastShared(from: Layered, own: ReadonlySet<QuestionId>): Record<QuestionId, AnswerValue> | undefined {
  const pending = Object.entries(from.answerMeta ?? {}).filter(([q, m]) => m.pendingPublish === true && !own.has(q));
  if (pending.length === 0) return undefined;
  const answers = { ...from.answers };
  for (const [q] of pending) {
    const shared = from.visibleAnswers[q]?.value;
    if (shared === undefined || shared === null) delete answers[q];
    else answers[q] = shared;
  }
  return answers;
}

/**
 * A review's status for the requester: a sign-off made against other answers needs another look (the check behind the staff's progress
 * bars), but a private answer alone never makes it so. It stands when it matches the answers as they are, or as last shared.
 * Only the status is told, never what changed or who changed it. A request that has ended keeps the stored status: nobody will look again.
 * A type with domain questions is judged only with those answers at hand; without them the stored status is left, never guessed.
 */
export function reviewStatusNow(
  def: WorkflowEngineDef & Pick<Definition, 'doorRequirements'>,
  sub: WorkflowSubmission,
  review: DomainReviewState,
  doors: DoorsInput | undefined,
): DomainReviewState['status'] {
  if (review.status !== 'signedOff' || def.workflow.stages.find((s) => s.id === sub.stage)?.kind === 'terminal') return review.status;
  if (doors === undefined && (def.doorRequirements ?? []).length > 0) return review.status;
  const stands = (s: WorkflowSubmission, d: DoorsInput | undefined): boolean => signOffIsCurrent(review.answersHash, signOffHash(def, s, review.domain, d));
  if (stands(sub, doors)) return 'signedOff';
  const answers = lastShared(sub, ownQuestionIds(def));
  const doorAnswers = doors && lastShared(doors.doorAnswers, new Set());
  if (answers === undefined && doorAnswers === undefined) return 'needsReReview';
  const sharedDoors = doors && doorAnswers ? { ...doors, doorAnswers: { ...doors.doorAnswers, answers: doorAnswers } } : doors;
  return stands(answers ? { ...sub, answers } : sub, sharedDoors) ? 'signedOff' : 'needsReReview';
}

/** The newest move into the stage the request is in now. */
export function latestMoveInto(stageId: string, history: readonly HistoryEvent[]): HistoryEvent | undefined {
  return history
    .filter((e) => e.toStage === stageId)
    .reduce<HistoryEvent | undefined>((best, e) => (best === undefined || e.at > best.at || (e.at === best.at && e.id > best.id) ? e : best), undefined);
}

/**
 * The decision is shown only when the latest move into the current stage was the decision itself: a request that was reopened
 * and then disqualified is "Not taken forward", and the earlier "Approved" no longer applies.
 */
export function decisionIsRecorded(def: Flow, stageId: string, history: readonly HistoryEvent[]): boolean {
  if (def.workflow.stages.find((s) => s.id === stageId)?.kind !== 'terminal') return false;
  const move = latestMoveInto(stageId, history);
  return move !== undefined && decisionTransitions(def).some((t) => t.id === move.action);
}

/**
 * The label of the body that has the request, only while it is in governance (D-100). It is the body the request was sent to, or one
 * the coordinator has shared since. One they only typed into the form is still private (D-41), and one shared for an earlier decision
 * no longer applies.
 */
export function governanceBodyOf(def: WorkflowEngineDef, sub: WorkflowSubmission, history: readonly HistoryEvent[]): string | undefined {
  if (!isGovernanceStage(def, sub.stage)) return undefined;
  const shared = sub.visibleAnswers[GOVERNANCE_BODY_QUESTION_ID];
  const sentTo = (latestMoveInto(sub.stage, history)?.detail as { governanceBodyId?: unknown } | undefined)?.governanceBodyId;
  const stored = sub.answerMeta?.[GOVERNANCE_BODY_QUESTION_ID]?.pendingPublish === true ? undefined : sub.answers[GOVERNANCE_BODY_QUESTION_ID];
  const id = shared !== undefined && shared.publishedAt >= sub.stageEnteredAt ? shared.value : (sentTo ?? stored);
  return def.questions.find((q) => q.id === GOVERNANCE_BODY_QUESTION_ID)?.options?.find((o) => o.id === id)?.label;
}

export type RequesterListFields = Pick<SubmissionListItem, 'progress' | 'questionCount' | 'askedBy' | 'decision' | 'governanceBody'>;

/** The recorded decision in three fields, each in words. Undefined unless all three are there. */
function decisionOf(view: Pick<SubmitterView, 'decision'>): RequesterListFields['decision'] {
  const d = view.decision;
  if (d === undefined) return undefined;
  const inWords = (id: string): string | undefined => {
    const value: AnswerValue | undefined = d.answers[id];
    return d.fields.find((f) => f.id === id)?.options?.find((o) => o.id === value)?.label;
  };
  const outcome = inWords(GOVERNANCE_DECISION_QUESTION_ID);
  const body = inWords(GOVERNANCE_BODY_QUESTION_ID);
  const on = d.answers[DECISION_DATE_QUESTION_ID];
  return outcome !== undefined && body !== undefined && typeof on === 'string' ? { outcome, body, on } : undefined;
}

/** How many IT domains are in each state, by what the owner may read of them (the same facts the request page draws). */
function progressOf(view: Pick<SubmitterView, 'routing' | 'domainReviews' | 'doors'>): RequesterListFields['progress'] {
  if (view.domainReviews.length === 0) return undefined;
  const routed = view.routing.filter((r) => r.routed);
  const states = domainStates({
    domains: [...routed, ...view.domainReviews.filter((r) => !routed.some((x) => x.domain === r.domain))].map((d) => ({ domain: d.domain, label: d.label })),
    reviews: view.domainReviews.map((r) => ({ domain: r.domain, status: r.status, openedAt: r.openedAt ?? '' })),
    items: (view.doors ?? []).map((i) => ({ domain: i.domain, state: i.state, touched: i.nothingSaved !== true })),
    since: '',
  });
  const count = (state: DomainStateName): number => states.filter((s) => s.state === state).length;
  return { signedOff: count('signedOff'), working: count('working'), waiting: count('waiting'), again: count('again') };
}

/** The extra facts of a row on Home. Counts only while the request is open; an ended request has its decision, or its stage alone. */
export function requesterListFields(def: Flow, view: SubmitterView): RequesterListFields {
  const stage = def.workflow.stages.find((s) => s.id === view.stage.id);
  const open = stage?.kind === 'active';
  const progress = open ? progressOf(view) : undefined;
  const request = open && waitsOnOwner(stage) ? view.infoRequest : undefined;
  const asked = request ? new Set(request.askedQuestionIds).size + request.followUps.length : 0;
  const decision = decisionOf(view);
  return {
    ...(progress !== undefined ? { progress } : {}),
    ...(asked > 0 ? { questionCount: asked } : {}),
    ...(request !== undefined ? { askedBy: request.askedBy } : {}),
    ...(decision !== undefined ? { decision } : {}),
    ...(view.governanceBody !== undefined ? { governanceBody: view.governanceBody } : {}),
  };
}
