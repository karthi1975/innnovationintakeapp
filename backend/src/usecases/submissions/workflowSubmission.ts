// The ONE place that converts between the port's `SubmissionAggregate` (later fields under `extra`) and
// the engine's flat `WorkflowSubmission`. Every use-case goes through these two functions.
//
// Known extras are lifted to flat fields; anything else stays under `extra`, so a field added by a later
// task survives a load-modify-save. Empty `followUps` and `visibleAnswers` are not stored. Misroute flags
// are separate items (not part of the aggregate), so they are passed in and never written back here.
import type { WorkflowSubmission, WorkflowExtras, MisrouteFlag, DomainReviewState } from '@intake/shared/engine/workflow/index';
import type { SubmissionAggregate } from '@intake/shared/ports/models';

/** The `extra` keys that have a flat counterpart on `WorkflowSubmission`. */
const LIFTED = [
  'followUps',
  'visibleAnswers',
  'answerMeta',
  'routing',
  'manualDecisions',
  'overrides',
  'infoRequest',
  'disqualification',
  'committeeSummary',
  'decisionSeenAt',
] as const satisfies readonly (keyof WorkflowExtras)[];
type Lifted = (typeof LIFTED)[number];

const isLifted = (key: string): key is Lifted => (LIFTED as readonly string[]).includes(key);

export function toWorkflowSubmission(agg: SubmissionAggregate, misrouteFlags: MisrouteFlag[] = []): WorkflowSubmission {
  const rest: Record<string, unknown> = {};
  const lifted: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(agg.extra)) {
    if (value === undefined) continue;
    (isLifted(key) ? lifted : rest)[key] = structuredClone(value);
  }
  const { domainReviews, extra: _extra, ...root } = structuredClone(agg);
  void _extra;
  return {
    ...root,
    extra: rest,
    followUps: [],
    visibleAnswers: {},
    ...(lifted as Partial<WorkflowExtras>),
    misrouteFlags: structuredClone(misrouteFlags),
    // The review items store the whole object, so the extra fields (withdrawal, assessment...) travel with it.
    domainReviews: domainReviews as DomainReviewState[],
  };
}

export function toAggregate(sub: WorkflowSubmission): SubmissionAggregate {
  const { followUps, visibleAnswers, answerMeta, routing, manualDecisions, overrides, infoRequest, disqualification, committeeSummary, decisionSeenAt, misrouteFlags, domainReviews, extra, ...root } =
    structuredClone(sub);
  void misrouteFlags;
  const lifted: Record<string, unknown> = {
    ...(followUps.length > 0 ? { followUps } : {}),
    ...(Object.keys(visibleAnswers).length > 0 ? { visibleAnswers } : {}),
    answerMeta,
    routing,
    manualDecisions,
    overrides,
    infoRequest,
    disqualification,
    committeeSummary,
    decisionSeenAt,
  };
  const cleaned = Object.fromEntries(Object.entries(lifted).filter(([, v]) => v !== undefined));
  return { ...root, extra: { ...extra, ...cleaned }, domainReviews };
}
