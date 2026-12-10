// The submitter projection (ARCH "Submitter projection"; D-10, D-24, D-41, D-46, D-49).
// Built field by field from an explicit list: nothing is copied by spreading, so a field added to the
// aggregate later cannot reach the submitter until someone decides to show it.
import type { AnswerValue, Definition, DomainId, QuestionId } from '../definitions/types.ts';
import { effectiveAnswers } from '../engine/answers/effective.ts';
import { decisionViewIds } from '../engine/workflow/state.ts';
import type { WorkflowEngineDef, WorkflowSubmission } from '../engine/workflow/types.ts';
import type { AuthContext, HistoryEvent, IsoTimestamp, PersonRef } from '../ports/models.ts';

export type ProjectionDef = WorkflowEngineDef & Pick<Definition, 'rubrics'>;

export type ScanStatus = 'uploading' | 'scanning' | 'clean' | 'infected' | 'notScanned';

/** An attachment as stored; `blobKey` and the rest of the storage detail never reach the projection. */
export interface ProjectableAttachment {
  id: string;
  blobKey: string;
  displayName: string;
  contentType: string;
  size: number;
  status: ScanStatus;
  uploadedBy: Pick<PersonRef, 'oid' | 'name'>;
  uploadedAt: IsoTimestamp;
}

export interface ProjectionInput {
  submission: WorkflowSubmission;
  /** All history events of the request; staff-only ones are dropped here. */
  history: readonly HistoryEvent[];
  attachments: readonly ProjectableAttachment[];
}

export const FOLLOW_UP_LABEL = 'Drafted with AI and checked by the analyst';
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

export interface SubmitterView {
  id: string;
  reference?: string;
  title: string;
  typeId: string;
  stage: { id: string; label: string };
  whatHappensNext: string;
  stageStrip: { id: string; label: string; state: 'done' | 'current' | 'upcoming' }[];
  owner: { name: string };
  assignee?: { name: string };
  answers: Record<QuestionId, { value: AnswerValue; provenance?: string }>;
  routing: { domain: DomainId; label: string; routed: boolean; reason: string }[];
  resolvedMisrouteFlags: { domain: DomainId; label: string; reason: string; resolution: { kind: 'remove' | 'keep'; reason: string } }[];
  infoRequest?: {
    message: string;
    askedQuestionIds: QuestionId[];
    askedBy: string;
    at: IsoTimestamp;
    followUps: { id: string; label: string; type: string; options?: { id: string; label: string }[]; note: string; answer?: AnswerValue | { cannotAnswer: true } }[];
  };
  disqualification?: { reason: string; at: IsoTimestamp };
  domainReviews: {
    domain: DomainId;
    label: string;
    status: 'awaiting' | 'signedOff' | 'needsReReview';
    reviewer?: string;
    signedOffAt?: IsoTimestamp;
    comment?: string;
    withdrawalReason?: string;
  }[];
  scores: { domain: DomainId; label: string; score: number; rationale: string; rubricLabel?: string }[];
  committeeSummary?: string;
  decision?: { answers: Record<QuestionId, AnswerValue> };
  attachments: { id: string; displayName: string; contentType: string; size: number; status: ScanStatus; uploadedBy: string; uploadedAt: IsoTimestamp; blocked: boolean; downloadable: boolean }[];
  history: { id: string; at: IsoTimestamp; actor: string; action: string; label: string; fromStage?: string; toStage?: string; domain?: DomainId; reason?: string }[];
}

export type ProjectionResult = { ok: true; view: SubmitterView } | { ok: false; code: 'FORBIDDEN'; reasons: string[] };

/** Non-transition events whose reason the submitter may read (a withdrawn sign-off, D-27). */
const REASON_VISIBLE_ACTIONS: readonly string[] = ['withdrawSignOff'];

export function projectForSubmitter(def: ProjectionDef, viewer: Pick<AuthContext, 'oid'>, input: ProjectionInput): ProjectionResult {
  const sub = input.submission;
  if (viewer.oid !== sub.submitter.oid) return { ok: false, code: 'FORBIDDEN', reasons: ["You can only see requests you submitted."] };

  const stages = def.workflow.stages;
  const current = stages.find((s) => s.id === sub.stage);
  const label = (d: DomainId): string => def.domains.find((x) => x.id === d)?.label ?? d;

  // Answers: the submitter's own are always visible; the staff's only once committed (D-41).
  const submitterViews = new Set(stages.flatMap((s) => s.editable.filter((e) => e.roles.includes('submitter')).map((e) => e.viewId)));
  const submitterQuestions = new Set(def.views.filter((v) => submitterViews.has(v.id)).flatMap((v) => v.questionIds));
  const merged: Record<QuestionId, AnswerValue> = {};
  for (const q of def.questions) {
    const v = submitterQuestions.has(q.id) ? sub.answers[q.id] : sub.visibleAnswers[q.id]?.value;
    if (v !== undefined && v !== null) merged[q.id] = v;
  }
  const shown = effectiveAnswers(def, merged);

  const decisionViews = new Set(decisionViewIds(def));
  const decisionQuestions = new Set(def.views.filter((v) => decisionViews.has(v.id)).flatMap((v) => v.questionIds));
  const decisionTransitions = new Set(
    def.workflow.transitions.filter((t) => t.requires.some((r) => 'viewComplete' in r && decisionViews.has(r.viewComplete))).map((t) => t.id),
  );
  const decisionRecorded = current?.kind === 'terminal' && input.history.some((e) => decisionTransitions.has(e.action));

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
  const flow = stages.filter((s) => s.kind !== 'terminal' || s.id === sub.stage);
  const at = flow.findIndex((s) => s.id === sub.stage);
  const stageStrip = flow.map((s, i) => ({ id: s.id, label: s.label, state: (i < at ? 'done' : i === at ? 'current' : 'upcoming') as 'done' | 'current' | 'upcoming' }));

  const routing: SubmitterView['routing'] = (sub.routing?.results ?? [])
    .filter((r) => r.final !== null)
    .map((r) => ({ domain: r.domain, label: r.domainLabel, routed: r.final === true, reason: r.finalReason }));

  const resolvedMisrouteFlags: SubmitterView['resolvedMisrouteFlags'] = sub.misrouteFlags.flatMap((f) =>
    f.status === 'resolved' && f.resolution ? [{ domain: f.domain, label: label(f.domain), reason: f.reason, resolution: { kind: f.resolution.kind, reason: f.resolution.reason } }] : [],
  );

  let infoRequest: SubmitterView['infoRequest'];
  if (sub.infoRequest) {
    infoRequest = {
      message: sub.infoRequest.message,
      askedQuestionIds: [...sub.infoRequest.askedQuestionIds],
      askedBy: sub.infoRequest.by.name,
      at: sub.infoRequest.at,
      followUps: sub.followUps
        .filter((f) => f.status === 'sent' || f.status === 'answered')
        .map((f) => {
          const a = sub.answers[f.id] as AnswerValue | { cannotAnswer: true } | undefined;
          return {
            id: f.id,
            label: f.label,
            type: f.type,
            ...(f.options ? { options: f.options.map((o) => ({ id: o.id, label: o.label })) } : {}),
            note: FOLLOW_UP_LABEL,
            ...(a !== undefined ? { answer: a } : {}),
          };
        }),
    };
  }

  const domainReviews: SubmitterView['domainReviews'] = sub.domainReviews.map((r) => ({
    domain: r.domain,
    label: label(r.domain),
    status: r.status,
    ...(r.status === 'signedOff' && r.signedOffBy ? { reviewer: r.signedOffBy } : {}),
    ...(r.status === 'signedOff' && r.signedOffAt ? { signedOffAt: r.signedOffAt } : {}),
    ...(r.status === 'signedOff' && r.comment ? { comment: r.comment } : {}),
    ...(r.withdrawal ? { withdrawalReason: r.withdrawal.reason } : {}),
  }));

  const scores: SubmitterView['scores'] = sub.domainReviews.flatMap((r) => {
    const a = r.assessment;
    if (!a || !a.confirmedBy) return [];
    const rubric = def.rubrics.find((x) => x.id === a.rubricId);
    return [{ domain: r.domain, label: label(r.domain), score: a.score, rationale: a.rationale, ...(rubric?.status === 'sample' ? { rubricLabel: SAMPLE_RUBRIC_LABEL } : {}) }];
  });

  const transitionById = new Map(def.workflow.transitions.map((t) => [t.id, t] as const));
  const history: SubmitterView['history'] = input.history
    .filter((e) => e.visibility === 'all')
    .map((e) => {
      const snap = (e.detail as { reasonVisibleToSubmitter?: unknown } | undefined)?.reasonVisibleToSubmitter;
      const visible = typeof snap === 'boolean' ? snap : transitionById.get(e.action)?.reasonVisibleToSubmitter ?? REASON_VISIBLE_ACTIONS.includes(e.action);
      return {
        id: e.id,
        at: e.at,
        actor: e.actor.name,
        action: e.action,
        label: transitionById.get(e.action)?.label ?? e.action,
        ...(e.fromStage !== undefined ? { fromStage: e.fromStage } : {}),
        ...(e.toStage !== undefined ? { toStage: e.toStage } : {}),
        ...(e.domain !== undefined ? { domain: e.domain } : {}),
        ...(visible && e.reason ? { reason: e.reason } : {}),
      };
    });

  const view: SubmitterView = {
    id: sub.id,
    ...(sub.reference !== undefined ? { reference: sub.reference } : {}),
    title: sub.title,
    typeId: sub.typeId,
    stage: { id: sub.stage, label: current?.label ?? sub.stage },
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
    ...(sub.committeeSummary?.confirmedBy ? { committeeSummary: sub.committeeSummary.text } : {}),
    ...(decisionRecorded ? { decision: { answers: decisionAnswers } } : {}),
    attachments: input.attachments
      .filter((a) => a.status !== 'uploading')
      .map((a) => ({
        id: a.id,
        displayName: a.displayName,
        contentType: a.contentType,
        size: a.size,
        status: a.status,
        uploadedBy: a.uploadedBy.name,
        uploadedAt: a.uploadedAt,
        blocked: a.status === 'infected',
        downloadable: a.status === 'clean' || a.status === 'notScanned',
      })),
    history,
  };
  return { ok: true, view };
}
