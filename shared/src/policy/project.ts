// The submitter projection (ARCH "Submitter projection"; D-10, D-24, D-41, D-46, D-49).
// Built field by field from an explicit list: nothing is copied by spreading, so a field added to the
// aggregate later cannot reach the submitter until someone decides to show it.
import type { AnswerValue, Definition, DomainId, QuestionId } from '../definitions/types.ts';
import { sharedDoorQuestions, type DoorRequirement } from '../definitions/doors.ts';
import { effectiveAnswers } from '../engine/answers/effective.ts';
import { requirementStates } from '../engine/doors/doors.ts';
import type { DocumentModel, DoorsInput, RequirementState, StateOptions } from '../engine/doors/types.ts';
import { isRemovedReview } from '../engine/workflow/removed.ts';
import { INFO_RESPONSE_VIEW_ID } from '../definitions/seed/views.ts';
import { decisionViewIds } from '../engine/workflow/state.ts';
import type { WorkflowEngineDef, WorkflowSubmission } from '../engine/workflow/types.ts';
import { CONFIRMED_BEFORE_CHANGE } from '../api/ai.ts';
import { REMOVED_FOR_OWNER, STATUS_LABEL } from '../api/attachments.ts';
import { decisionIsRecorded, governanceBodyOf, ownQuestionIds, reviewStatusNow } from './requesterFields.ts';
import { domainWorkOf, type DomainWork } from './domainWork.ts';
import { intakeRoleInText, reviewerLabel } from './roleLabel.ts';
import type { AuthContext, HistoryEvent, IsoTimestamp, PersonRef } from '../ports/models.ts';

export interface EarlierInfo {
  question: string;
  askedBy?: string;
  askedAt?: IsoTimestamp;
  /** The requester's own reply. Absent when there was none, or when it was saved by staff and not shared with them. */
  reply?: string;
  repliedAt?: IsoTimestamp;
}

export type ProjectionDef = WorkflowEngineDef & Pick<Definition, 'rubrics' | 'doorRequirements' | 'documentKinds'> & Partial<Pick<Definition, 'aiTasks'>>;

export type ScanStatus = 'uploading' | 'scanning' | 'clean' | 'infected' | 'notScanned' | 'removed';

/** An attachment as stored; `blobKey` and the rest of the storage detail never reach the projection. */
export interface ProjectableAttachment {
  id: string;
  blobKey: string;
  displayName: string;
  contentType: string;
  size: number;
  status: ScanStatus;
  /** What the owner reads for who added it: "You", or a role. Never a person's id. */
  uploadedBy: Pick<PersonRef, 'name'> & { oid?: string };
  uploadedAt: IsoTimestamp;
  /** The label of the document kind, when the file is tagged. */
  documentKind?: string;
  /** Set on a removed file: the date only. */
  removedAt?: IsoTimestamp;
}

export interface ProjectionInput {
  submission: WorkflowSubmission;
  /** All history events of the request; staff-only ones are dropped here. */
  history: readonly HistoryEvent[];
  attachments: readonly ProjectableAttachment[];
  /** Door state as stored. Optional: without it, or with no door requirements, the view has no `doors`. */
  doors?: DoorsInput | undefined;
  /** The same door state for a caller that does not send `doors` in its view: read only to tell whether a sign-off still stands. */
  reviewDoors?: DoorsInput | undefined;
  /**
   * Which confirmations were made from inputs that have since changed (the request's answers, the committed answers of the IT
   * domains, the documents a score reads). The server works it out where those are known; absent means none.
   */
  confirmedOutdated?: { summary: boolean; domains: Record<string, boolean> } | undefined;
  /** Committed values and extras a produced document reads, passed on to the door engine. */
  doorOptions?: StateOptions | undefined;
  /**
   * The confirmed committee summary is the combined-insights one (version 2). It quotes the domains' private answers, so the owner gets
   * nothing of it, edited or not. The server knows which kind it is (the suggestion it was confirmed from); the projection only obeys.
   */
  committeeSummaryStaffOnly?: boolean | undefined;
}

/** What the request owner sees of one door requirement, as far as its `submitterSees` setting allows. */
export interface SubmitterDoorItem {
  requirementId: string;
  domain: DomainId;
  label: string;
  state: RequirementState;
  /** Set only on a `complete` item with nothing saved (every question optional and untouched): that is not work yet. Absent otherwise. */
  nothingSaved?: true;
  /** Plain words for the state; empty when none is needed. */
  reason: string;
  /** `statusAndContent` only, and only committed values. */
  content?: {
    answers?: Record<QuestionId, AnswerValue>;
    externalForm?: { status: string; reference?: string; link?: string };
    document?: { seq: number; issuedAt: IsoTimestamp; model: DocumentModel };
  };
}

export const FOLLOW_UP_LABEL = 'Drafted with AI and checked by the analyst';
/** The same by the request type: on an IT request it is the intake coordinator who checked it. */
export const followUpLabel = (def: Parameters<typeof intakeRoleInText>[0]): string => `Drafted with AI and checked by ${intakeRoleInText(def)}`;
export const SAMPLE_RUBRIC_LABEL = 'Sample rubric';

/** How a person dealt with an AI suggestion that became their answer. */
export type AiDecisionOutcome = 'accepted' | 'edited';

// Provenance that survives a reload. The owner reads "you"; staff read the third person.
export const AI_PROVENANCE_LABEL = 'Suggested by AI, accepted by you';
export const AI_PROVENANCE_EDITED_LABEL = 'Suggested by AI, edited by you';
export const AI_PROVENANCE_STAFF_LABEL = 'Suggested by AI, accepted by the submitter';
export const AI_PROVENANCE_STAFF_EDITED_LABEL = 'Suggested by AI, edited by the submitter';

/**
 * The provenance line for an answer, from its `answerMeta` entry, or undefined when the answer did not come from
 * an AI suggestion. A record written before the outcome was kept (`source: 'ai'` alone) reads as accepted.
 */
export function aiProvenanceLabel(
  meta: { source?: string | undefined; aiDecision?: AiDecisionOutcome | undefined } | undefined,
  audience: 'submitter' | 'staff',
): string | undefined {
  if (meta?.source !== 'ai') return undefined;
  const edited = meta.aiDecision === 'edited';
  if (audience === 'submitter') return edited ? AI_PROVENANCE_EDITED_LABEL : AI_PROVENANCE_LABEL;
  return edited ? AI_PROVENANCE_STAFF_EDITED_LABEL : AI_PROVENANCE_STAFF_LABEL;
}

export interface SubmitterFollowUp {
  id: string;
  label: string;
  type: string;
  options?: { id: string; label: string }[];
  help?: string;
  note: string;
  answer?: AnswerValue | { cannotAnswer: true };
}

/** What the requester reads about a domain the AI added (ARCH ai-routing-adds §8, ADR-RA16). */
export const AI_ADDED_REASON = 'Added automatically by AI.';
export const AI_ADDED_HISTORY_LABEL = 'IT domain added automatically by AI';
/** The owner's history line when a domain was taken off after a misroute flag: names the domain only, never the staff reason. */
export const REMOVED_HISTORY_LABEL = 'IT domain removed';

export interface SubmitterView {
  id: string;
  reference?: string;
  title: string;
  typeId: string;
  stage: { id: string; label: string };
  /** Whether the IT domains can work on it now: a domain that has not signed off reads as paused or not finished where they cannot. Absent from an older server. */
  domainWork?: DomainWork;
  /** When the request entered this stage: the same date as in the list, so both give the same age. The server always sends it. */
  stageEnteredAt: IsoTimestamp;
  whatHappensNext: string;
  stageStrip: { id: string; label: string; state: 'done' | 'current' | 'upcoming' }[];
  owner: { name: string };
  assignee?: { name: string };
  answers: Record<QuestionId, { value: AnswerValue; provenance?: string }>;
  /** `addedByAi` and `quotes` (the requester's own words, from the AI's evidence) mark a domain the AI added. Never the AI's sentence, criterion or confidence (D-81). */
  routing: {
    domain: DomainId;
    label: string;
    routed: boolean;
    reason: string;
    addedByAi?: true;
    quotes?: string[];
    /** A person (not a rule) decided this domain: a hand decision or an override. Without it the rules of the request type routed it. */
    byDecision?: true;
  }[];
  resolvedMisrouteFlags: { domain: DomainId; label: string; reason: string; resolution: { kind: 'remove' | 'keep'; reason: string } }[];
  /**
   * The earlier rounds of "ask for more information", oldest first: what was asked of the requester then and what they answered. Only the question as it was
   * sent to them, who asked and when, and their own reply. A round that was undone is not listed. Absent when there is none.
   */
  earlierInfo?: EarlierInfo[];
  infoRequest?: {
    message: string;
    askedQuestionIds: QuestionId[];
    askedBy: string;
    at: IsoTimestamp;
    /** The questions of THIS request for information: the ones the person answers now. */
    followUps: SubmitterFollowUp[];
    /** Questions answered for an earlier request for information: shown read-only, never asked again. */
    answeredEarlier: SubmitterFollowUp[];
  };
  disqualification?: { reason: string; at: IsoTimestamp };
  domainReviews: {
    domain: DomainId;
    label: string;
    status: 'awaiting' | 'signedOff' | 'needsReReview';
    /** When the IT domain was asked. */
    openedAt?: IsoTimestamp;
    reviewer?: string;
    signedOffAt?: IsoTimestamp;
    comment?: string;
    withdrawalReason?: string;
  }[];
  /**
   * `confirmedBy` is a role with the IT domain ("Security reviewer"), never a person. `scaleMax` is the top of the rubric's scale.
   * `outdated` is set, with its words, when the answers changed after the score was confirmed.
   */
  scores: {
    domain: DomainId;
    label: string;
    score: number;
    scaleMax?: number;
    confirmedBy: string;
    rationale: string;
    rubricLabel?: string;
    outdated?: true;
    outdatedLabel?: string;
  }[];
  committeeSummary?: string;
  /** Set when the definition has no rubric: there will never be a score to show. */
  noScores?: true;
  /** Set when the definition has no committee-summary task: there will never be a summary to show. */
  noCommitteeSummary?: true;
  /** Set, with its words, when the answers changed after the summary was confirmed. */
  committeeSummaryOutdated?: true;
  committeeSummaryOutdatedLabel?: string;
  /** Present only when the request has door requirements the owner may see (`submitterSees` is not `nothing`). */
  doors?: SubmitterDoorItem[];
  /** `fields` names each answered decision question (and the labels of its choices), so the browser needs no word table of its own. */
  decision?: { answers: Record<QuestionId, AnswerValue>; fields: { id: QuestionId; label: string; options?: { id: string; label: string }[] }[] };
  /** The label of the governance body that has the request, only while it is in governance (D-100). Once decided, `decision` holds the body. */
  governanceBody?: string;
  attachments: SubmitterFile[];
  history: { id: string; at: IsoTimestamp; actor: string; action: string; label: string; fromStage?: string; toStage?: string; domain?: DomainId; reason?: string }[];
}

/** A file as the owner reads it, and as the export lists it. `uploadedBy` is a label ("You", "Business analyst"), never an id. */
export interface SubmitterFile {
  id: string;
  displayName: string;
  contentType: string;
  size: number;
  status: ScanStatus;
  /** The status in words. */
  statusLabel: string;
  /** The label of the kind of document, when tagged. */
  documentKind?: string;
  uploadedBy: string;
  uploadedAt: IsoTimestamp;
  blocked: boolean;
  downloadable: boolean;
  /** A removed file: the date. There is no reason and no name. */
  removedAt?: IsoTimestamp;
}

export type ProjectionResult = { ok: true; view: SubmitterView } | { ok: false; code: 'FORBIDDEN'; reasons: string[] };

/** Non-transition events whose reason the submitter may read (a withdrawn sign-off, D-27). */
const REASON_VISIBLE_ACTIONS: readonly string[] = ['withdrawSignOff'];

export function projectForSubmitter(def: ProjectionDef, viewer: Pick<AuthContext, 'oid'>, input: ProjectionInput): ProjectionResult {
  const sub = input.submission;
  if (viewer.oid !== sub.submitter.oid) return { ok: false, code: 'FORBIDDEN', reasons: ['You can only see requests you submitted.'] };

  const stages = def.workflow.stages;
  const current = stages.find((s) => s.id === sub.stage);
  const label = (d: DomainId): string => def.domains.find((x) => x.id === d)?.label ?? d;

  // Answers: the submitter's own are always visible; the staff's only once committed (D-41).
  const submitterQuestions = ownQuestionIds(def);
  const merged: Record<QuestionId, AnswerValue> = {};
  for (const q of def.questions) {
    const v = submitterQuestions.has(q.id) ? sub.answers[q.id] : sub.visibleAnswers[q.id]?.value;
    if (v !== undefined && v !== null) merged[q.id] = v;
  }
  const shown = effectiveAnswers(def, merged);

  const decisionViews = new Set(decisionViewIds(def));
  const decisionQuestions = new Set(def.views.filter((v) => decisionViews.has(v.id)).flatMap((v) => v.questionIds));
  const decisionRecorded = decisionIsRecorded(def, sub.stage, input.history);
  const governanceBody = governanceBodyOf(def, sub, input.history);

  const answers: SubmitterView['answers'] = {};
  const decisionAnswers: Record<QuestionId, AnswerValue> = {};
  for (const [id, value] of Object.entries(shown)) {
    if (decisionQuestions.has(id)) {
      if (decisionRecorded) decisionAnswers[id] = value;
      continue;
    }
    const provenance = submitterQuestions.has(id) ? aiProvenanceLabel(sub.answerMeta?.[id], 'submitter') : undefined;
    answers[id] = provenance !== undefined ? { value, provenance } : { value };
  }

  // Stage strip: the stages a request normally passes through, plus the terminal one it is in.
  // Where the requester's own answers route the request (`routingConfirmation: 'none'`), a stage it never entered (the
  // coordinator's, when it went straight to the domains) is not part of this request's path, so it is left out.
  const entered = new Set<string>([sub.stage, ...input.history.flatMap((e) => [e.fromStage, e.toStage].filter((x): x is string => x !== undefined))]);
  const skippable = def.workflow.routingConfirmation === 'none' && input.history.length > 0;
  const normal = stages.filter((s) => s.kind !== 'terminal' || s.id === sub.stage);
  const nowAt = normal.findIndex((s) => s.id === sub.stage);
  const flow = skippable ? normal.filter((s, i) => i >= nowAt || entered.has(s.id)) : normal;
  const at = flow.findIndex((s) => s.id === sub.stage);
  const stageStrip = flow.map((s, i) => ({ id: s.id, label: s.label, state: (i < at ? 'done' : i === at ? 'current' : 'upcoming') as 'done' | 'current' | 'upcoming' }));

  const routing: SubmitterView['routing'] = (sub.routing?.results ?? [])
    .filter((r) => r.final !== null)
    .map((r) => {
      if (r.final === true && r.override?.source === 'ai') {
        const quotes = (r.override.ai?.evidence ?? []).map((e) => e.quote);
        return { domain: r.domain, label: r.domainLabel, routed: true, reason: AI_ADDED_REASON, addedByAi: true as const, ...(quotes.length > 0 ? { quotes } : {}) };
      }
      return {
        domain: r.domain,
        label: r.domainLabel,
        routed: r.final === true,
        reason: r.finalReason,
        ...(r.final === true && (r.override !== undefined || r.manualDecision !== undefined) ? { byDecision: true as const } : {}),
      };
    });

  const resolvedMisrouteFlags: SubmitterView['resolvedMisrouteFlags'] = sub.misrouteFlags.flatMap((f) =>
    f.status === 'resolved' && f.resolution
      ? [{ domain: f.domain, label: label(f.domain), reason: f.reason, resolution: { kind: f.resolution.kind, reason: f.resolution.reason } }]
      : [],
  );

  let infoRequest: SubmitterView['infoRequest'];
  if (sub.infoRequest) {
    const currentIds = new Set(sub.infoRequest.followUpIds);
    const asSubmitter = (f: WorkflowSubmission['followUps'][number]): SubmitterFollowUp => {
      const a = sub.answers[f.id] as AnswerValue | { cannotAnswer: true } | undefined;
      return {
        id: f.id,
        label: f.label,
        type: f.type,
        ...(f.options ? { options: f.options.map((o) => ({ id: o.id, label: o.label })) } : {}),
        ...(f.help !== undefined ? { help: f.help } : {}),
        note: followUpLabel(def),
        ...(a !== undefined ? { answer: a } : {}),
      };
    };
    infoRequest = {
      message: sub.infoRequest.message,
      askedQuestionIds: [...sub.infoRequest.askedQuestionIds],
      askedBy: sub.infoRequest.by.name,
      at: sub.infoRequest.at,
      followUps: sub.followUps.filter((f) => (f.status === 'sent' || f.status === 'answered') && currentIds.has(f.id)).map(asSubmitter),
      answeredEarlier: sub.followUps.filter((f) => f.status === 'answered' && !currentIds.has(f.id)).map(asSubmitter),
    };
  }

  // A review of a domain that is no longer routed is not listed: the requester reads the same IT domains as the routing list.
  // A review the decision closed stays: its domain is still routed, and its sign-off and comment are the requester's to read (D-10).
  // A sign-off made against other answers reads as needing another look (`reviewStatusNow`), and what belongs to a standing sign-off is then not sent.
  const domainReviews: SubmitterView['domainReviews'] = sub.domainReviews
    .filter((r) => !isRemovedReview(sub, r))
    .map((r) => {
      const status = reviewStatusNow(def, sub, r, input.doors ?? input.reviewDoors);
      return {
        domain: r.domain,
        label: label(r.domain),
        status,
        openedAt: r.openedAt,
        ...(status === 'signedOff' && r.signedOffBy ? { reviewer: r.signedOffBy } : {}),
        ...(status === 'signedOff' && r.signedOffAt ? { signedOffAt: r.signedOffAt } : {}),
        ...(status === 'signedOff' && r.comment ? { comment: r.comment } : {}),
        ...(r.withdrawal ? { withdrawalReason: r.withdrawal.reason } : {}),
      };
    });

  const scores: SubmitterView['scores'] = sub.domainReviews
    .filter((r) => !isRemovedReview(sub, r))
    .flatMap((r) => {
      const a = r.assessment;
      if (!a || !a.confirmedBy) return [];
      const rubric = def.rubrics.find((x) => x.id === a.rubricId);
      const outdated = input.confirmedOutdated?.domains[r.domain] === true;
      return [
        {
          domain: r.domain,
          label: label(r.domain),
          score: a.score,
          ...(rubric !== undefined ? { scaleMax: rubric.scale.max } : {}),
          confirmedBy: reviewerLabel(label(r.domain)),
          rationale: a.rationale,
          ...(rubric?.status === 'sample' ? { rubricLabel: SAMPLE_RUBRIC_LABEL } : {}),
          ...(outdated ? { outdated: true as const, outdatedLabel: CONFIRMED_BEFORE_CHANGE } : {}),
        },
      ];
    });

  const transitionById = new Map(def.workflow.transitions.map((t) => [t.id, t] as const));
  const history: SubmitterView['history'] = input.history
    .filter((e) => e.visibility === 'all')
    .map((e) => {
      const snap = (e.detail as { reasonVisibleToSubmitter?: unknown } | undefined)?.reasonVisibleToSubmitter;
      const visible = typeof snap === 'boolean' ? snap : (transitionById.get(e.action)?.reasonVisibleToSubmitter ?? REASON_VISIBLE_ACTIONS.includes(e.action));
      // An event that says only that something happened (not who did it) names no one.
      const hidesWho = (e.detail as { identityVisibleToSubmitter?: unknown } | undefined)?.identityVisibleToSubmitter === false;
      return {
        id: e.id,
        at: e.at,
        actor: hidesWho ? 'Staff' : e.actor.name,
        action: e.action,
        label:
          e.action === 'routing.aiAdded'
            ? `${AI_ADDED_HISTORY_LABEL}${e.domain !== undefined ? `: ${label(e.domain)}` : ''}`
            : e.action === 'routing.removed'
              ? `${REMOVED_HISTORY_LABEL}${e.domain !== undefined ? `: ${label(e.domain)}` : ''}`
              : (transitionById.get(e.action)?.label ?? EVENT_WORDS[e.action]?.(e.domain !== undefined ? label(e.domain) : undefined) ?? DOOR_EVENT_LABELS[e.action] ?? e.action),
        ...(e.fromStage !== undefined ? { fromStage: e.fromStage } : {}),
        ...(e.toStage !== undefined ? { toStage: e.toStage } : {}),
        ...(e.domain !== undefined ? { domain: e.domain } : {}),
        ...(visible && e.reason ? { reason: e.reason } : {}),
      };
    });

  const doors = projectDoors(def, sub, input, shown);
  const earlierInfo = earlierRounds(def, input.history);

  const view: SubmitterView = {
    id: sub.id,
    ...(sub.reference !== undefined ? { reference: sub.reference } : {}),
    title: sub.title,
    typeId: sub.typeId,
    stage: { id: sub.stage, label: current?.label ?? sub.stage },
    domainWork: domainWorkOf(current),
    stageEnteredAt: sub.stageEnteredAt,
    whatHappensNext: current?.whatHappensNext ?? '',
    stageStrip,
    owner: { name: sub.submitter.name },
    ...(sub.assignee ? { assignee: { name: sub.assignee.name } } : {}),
    answers,
    routing,
    resolvedMisrouteFlags,
    ...(infoRequest ? { infoRequest } : {}),
    ...(sub.disqualification ? { disqualification: { reason: sub.disqualification.reason, at: sub.disqualification.at } } : {}),
    domainReviews,
    scores,
    // Panels this definition has no use for (no rubric, no committee-summary task); only said where the requester routes the request.
    ...(def.workflow.routingConfirmation === 'none' && def.rubrics.length === 0 ? { noScores: true as const } : {}),
    ...(def.workflow.routingConfirmation === 'none' && !(def.aiTasks ?? []).some((t) => t.kind === 'committeeSummary') ? { noCommitteeSummary: true as const } : {}),
    ...(sub.committeeSummary?.confirmedBy && input.committeeSummaryStaffOnly !== true ? { committeeSummary: sub.committeeSummary.text } : {}),
    ...(sub.committeeSummary?.confirmedBy && input.committeeSummaryStaffOnly !== true && input.confirmedOutdated?.summary === true
      ? { committeeSummaryOutdated: true as const, committeeSummaryOutdatedLabel: CONFIRMED_BEFORE_CHANGE }
      : {}),
    ...(doors.length > 0 ? { doors } : {}),
    ...(decisionRecorded
      ? {
          decision: {
            answers: decisionAnswers,
            fields: def.questions
              .filter((q) => q.id in decisionAnswers)
              .map((q) => ({ id: q.id, label: q.label, ...(q.options ? { options: q.options.map((o) => ({ id: o.id, label: o.label })) } : {}) })),
          },
        }
      : {}),
    ...(governanceBody !== undefined ? { governanceBody } : {}),
    attachments: input.attachments
      .filter((a) => a.status !== 'uploading')
      .map((a): SubmitterFile => {
        const removed = a.status === 'removed';
        return {
          id: a.id,
          displayName: removed ? REMOVED_FOR_OWNER : a.displayName,
          contentType: a.contentType,
          size: a.size,
          status: a.status,
          statusLabel: removed ? REMOVED_FOR_OWNER : STATUS_LABEL[a.status],
          ...(a.documentKind !== undefined && !removed ? { documentKind: a.documentKind } : {}),
          uploadedBy: a.uploadedBy.name,
          uploadedAt: a.uploadedAt,
          blocked: a.status === 'infected',
          downloadable: a.status === 'clean' || a.status === 'notScanned',
          ...(removed && a.removedAt !== undefined ? { removedAt: a.removedAt } : {}),
        };
      }),
    history,
    ...(earlierInfo.length > 0 ? { earlierInfo } : {}),
  };
  return { ok: true, view };
}

/** Door questions a requirement shows: its own view, plus the result view of a required document. */
function requirementViewIds(r: DoorRequirement): string[] {
  return r.kind === 'questions' ? [r.viewId] : r.kind === 'requiredDocument' && r.resultViewId !== undefined ? [r.resultViewId] : [];
}

/** The words for the events the owner can be sent that are not a workflow step. The domain's name is given when the event has one. */
const EVENT_WORDS: Record<string, (domain: string | undefined) => string> = {
  created: () => 'Request started',
  signOff: (d) => (d ? `${d} signed off` : 'An IT domain signed off'),
  withdrawSignOff: (d) => (d ? `${d} sign-off withdrawn` : 'An IT domain sign-off was withdrawn'),
  undo: () => 'A step was undone',
};

/** How history reads door events the owner may see at all (only a waiver and its restoring are shown). */
const DOOR_EVENT_LABELS: Record<string, string> = {
  'door.waived': 'An IT domain requirement was waived',
  'door.unwaived': 'An IT domain requirement was restored',
};

export type SubmitterSees = 'nothing' | 'status' | 'statusAndContent';

/** How much of a door requirement the owner may see. `submitterSees: null` (undecided) counts as `nothing`. */
export function submitterSeesOf(r: Pick<DoorRequirement, 'settings'>): SubmitterSees {
  const sees = r.settings.submitterSees;
  return sees === 'status' || sees === 'statusAndContent' ? sees : 'nothing';
}

/**
 * The state in words, as the owner may read it. A waiver's reason is part of the state's wording, and it is shown only
 * with `statusAndContent`; below that the owner reads that the requirement is waived and nothing more.
 */
export function submitterStateReason(state: RequirementState, reason: string, sees: SubmitterSees): string {
  return state === 'waived' && sees !== 'statusAndContent' ? 'Waived' : reason;
}

/**
 * Door work as the owner sees it (ARCH-door-requirements section 7). `nothing` leaves the requirement out, `status`
 * gives its state in words, `statusAndContent` adds committed values. A value typed by staff is committed only once it is
 * in `visibleAnswers` (D-41); a value in `answers` is shown only when the owner is the sole person who answers the
 * requirement. `submitterSees: null` (undecided) is treated as `nothing`.
 */
function projectDoors(def: ProjectionDef, sub: WorkflowSubmission, input: ProjectionInput, shown: Record<QuestionId, AnswerValue>): SubmitterDoorItem[] {
  const doors = input.doors;
  const reqs = def.doorRequirements ?? [];
  if (doors === undefined || reqs.length === 0) return [];
  const states = requirementStates(def, sub, doors, input.doorOptions);
  const out: SubmitterDoorItem[] = [];
  // Fail-safe (D-60): a shared question that some requirement showing it does not let the owner read is read nowhere.
  const hidden = new Set([...sharedDoorQuestions(def)].filter(([, asking]) => asking.some((x) => submitterSeesOf(x) !== 'statusAndContent')).map(([id]) => id));
  for (const r of reqs) {
    const sees = submitterSeesOf(r);
    if (sees === 'nothing') continue;
    const st = states.find((x) => x.requirementId === r.id);
    if (!st || st.state === 'inactive' || st.state === 'notApplicable') continue;
    const item: SubmitterDoorItem = {
      requirementId: r.id,
      domain: r.domain,
      label: r.label,
      state: st.state,
      ...(st.state === 'complete' && !st.touched ? { nothingSaved: true as const } : {}),
      reason: submitterStateReason(st.state, st.reason, sees),
    };
    if (sees === 'statusAndContent') {
      const content: NonNullable<SubmitterDoorItem['content']> = {};
      const own = r.settings.responsible?.length === 1 && r.settings.responsible[0] === 'submitter';
      const values: Record<QuestionId, AnswerValue> = { ...shown };
      for (const q of def.questions) {
        if (q.scope !== 'door') continue;
        const v = own ? doors.doorAnswers.answers[q.id] : doors.doorAnswers.visibleAnswers[q.id]?.value;
        if (v !== undefined && v !== null) values[q.id] = v;
      }
      const effective = effectiveAnswers(def, values);
      const ids = requirementViewIds(r).flatMap((vid) => def.views.find((v) => v.id === vid)?.questionIds ?? []);
      const answers: Record<QuestionId, AnswerValue> = {};
      for (const id of ids) if (effective[id] !== undefined && !hidden.has(id)) answers[id] = effective[id] as AnswerValue;
      if (Object.keys(answers).length > 0) content.answers = answers;
      const prog = doors.progress.find((p) => p.requirementId === r.id);
      if (r.kind === 'externalForm' && prog?.externalForm) {
        const ef = prog.externalForm;
        content.externalForm = {
          status: r.statusOptions.find((o) => o.id === ef.statusId)?.label ?? ef.statusId,
          ...(ef.reference !== undefined ? { reference: ef.reference } : {}),
          ...(ef.link !== undefined ? { link: ef.link } : {}),
        };
      }
      if (r.kind === 'producedDocument') {
        const latest = doors.snapshots
          .filter((s) => s.requirementId === r.id)
          .reduce<(typeof doors.snapshots)[number] | undefined>((b, s) => (b === undefined || s.seq > b.seq ? s : b), undefined);
        if (latest) content.document = { seq: latest.seq, issuedAt: latest.issuedAt, model: latest.model };
      }
      if (Object.keys(content).length > 0) item.content = content;
    }
    out.push(item);
  }
  return out;
}

/**
 * What the requester may read of the rounds of "ask for more information" before the one that is open. Each step that asked again carries, on its own
 * event, what it replaced (`detail.before`): the question that had been sent to the requester and the reply they had given. Only those two are read, and
 * only these fields of them; no other part of the event. The reply is a question of the requester's own, which they always read as stored (the same rule as their
 * answers on the page, whoever saved them last): what they read of the reply the moment before the second ask is exactly what they read of it afterwards,
 * so nothing is held back and no private mark is read. A step that was undone is not a round, and an
 * event written before this was kept has nothing to give.
 */
function earlierRounds(def: Pick<ProjectionDef, 'views' | 'workflow'>, history: readonly HistoryEvent[]): EarlierInfo[] {
  const events = history.filter((e) => e.visibility === 'all').sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.id < b.id ? -1 : 1));
  const undone = new Set(
    events.flatMap((e) => (e.action === 'undo' ? [(e.detail as { undoes?: string } | undefined)?.undoes] : [])).filter((x): x is string => typeof x === 'string'),
  );
  // The same rule as the page: the questions the requester answers are read as stored, so what they read of the reply is the same before and after.
  const own = ownQuestionIds(def);
  const replyIds = new Set((def.views.find((v) => v.id === INFO_RESPONSE_VIEW_ID)?.questionIds ?? []).filter((q) => own.has(q)));
  const rounds: EarlierInfo[] = [];
  for (const e of events) {
    if (e.action !== 'requestInfo' || undone.has(e.id)) continue;
    const before = (
      e.detail as { before?: { infoRequest?: { message?: unknown; by?: { name?: unknown }; at?: unknown }; infoReply?: { answers?: Record<string, unknown> } } } | undefined
    )?.before;
    const question = before?.infoRequest?.message;
    if (typeof question !== 'string' || question.trim() === '') continue;
    const said = [...replyIds].map((q) => before?.infoReply?.answers?.[q]).filter((a): a is string => typeof a === 'string' && a.trim() !== '');
    const repliedAt = said.length === 0 ? undefined : events.filter((x) => x.action === 'respondInfo' && x.at <= e.at).at(-1)?.at;
    const by = before?.infoRequest?.by?.name;
    const at = before?.infoRequest?.at;
    rounds.push({
      question: question.trim(),
      ...(typeof by === 'string' ? { askedBy: by } : {}),
      ...(typeof at === 'string' ? { askedAt: at } : {}),
      ...(said.length > 0 ? { reply: said.join('\n\n') } : {}),
      ...(repliedAt !== undefined ? { repliedAt } : {}),
    });
  }
  return rounds;
}
