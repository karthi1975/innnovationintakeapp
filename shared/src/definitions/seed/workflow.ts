// Workflow for the Innovation seed (ARCH "Workflow (Innovation seed)"; D-22, D-26, D-27, D-48).
import type { Stage, Transition, WorkflowDefinition } from '../types.ts';
import {
  GOVERNANCE_VIEW_ID,
  INFO_RESPONSE_VIEW_ID,
  ROUND1_VIEW_ID,
  ROUND2_VIEW_ID,
  ROUND3_VIEW_ID,
} from './views.ts';

export const STAGE_IDS = {
  draft: 'draft',
  triage: 'triage',
  moreInfo: 'moreInfo',
  assessment: 'assessment',
  domainReview: 'domainReview',
  governance: 'governance',
  decided: 'decided',
  disqualified: 'disqualified',
  withdrawn: 'withdrawn',
} as const;

export const STAGES: Stage[] = [
  {
    id: 'draft',
    label: 'Draft',
    kind: 'draft',
    owner: 'submitter',
    whatHappensNext: 'You can keep editing. When you send it, a business analyst reviews it.',
    editable: [{ viewId: ROUND1_VIEW_ID, roles: ['submitter'] }],
    queue: false,
  },
  {
    id: 'triage',
    label: 'With a business analyst',
    kind: 'active',
    owner: 'ba',
    whatHappensNext: 'A business analyst reviews your idea and may ask you for more information.',
    editable: [{ viewId: ROUND2_VIEW_ID, roles: ['ba', 'admin'] }],
    queue: true,
  },
  {
    id: 'moreInfo',
    label: 'Waiting for you',
    kind: 'active',
    owner: 'submitter',
    whatHappensNext: 'The business analyst needs more information from you. Answer it to continue.',
    editable: [
      { viewId: ROUND1_VIEW_ID, roles: ['submitter'] },
      { viewId: INFO_RESPONSE_VIEW_ID, roles: ['submitter'] },
    ],
    queue: true,
  },
  {
    id: 'assessment',
    label: 'Being assessed',
    kind: 'active',
    owner: 'ba',
    whatHappensNext: 'A business analyst is assessing your idea and deciding which IT domains review it.',
    editable: [
      { viewId: ROUND2_VIEW_ID, roles: ['ba', 'admin'] },
      { viewId: ROUND3_VIEW_ID, roles: ['ba', 'admin'] },
    ],
    queue: true,
  },
  {
    id: 'domainReview',
    label: 'In domain review',
    kind: 'active',
    owner: 'routedDomains',
    whatHappensNext: 'Each IT domain that applies reviews your idea and signs off.',
    editable: [],
    signOffOpen: true,
    queue: true,
  },
  {
    id: 'governance',
    label: 'With governance',
    kind: 'active',
    owner: 'ba',
    whatHappensNext: 'A governance body decides. The business analyst records the decision.',
    editable: [{ viewId: GOVERNANCE_VIEW_ID, roles: ['ba', 'admin'] }],
    signOffOpen: true,
    queue: true,
  },
  {
    id: 'decided',
    label: 'Decided',
    kind: 'terminal',
    owner: 'ba',
    whatHappensNext: 'The decision is recorded. Nothing more happens in this system.',
    editable: [],
    queue: false,
  },
  {
    id: 'disqualified',
    label: 'Not taken forward',
    kind: 'terminal',
    owner: 'ba',
    whatHappensNext: 'This idea was not taken forward. The reason is shown on the request.',
    editable: [],
    queue: false,
  },
  {
    id: 'withdrawn',
    label: 'Withdrawn',
    kind: 'terminal',
    owner: 'submitter',
    whatHappensNext: 'You withdrew this request. Nothing more happens.',
    editable: [],
    queue: false,
  },
];

// D-48: every seed reason is visible to the submitter; an Admin can hide it per transition.
// D-26: only requestInfo, startAssessment and disqualify are undoable.
export const TRANSITIONS: Transition[] = [
  {
    id: 'submit',
    label: 'Send',
    from: ['draft'],
    to: 'triage',
    roles: ['submitter'],
    requires: [{ viewComplete: ROUND1_VIEW_ID }],
    reason: 'none',
    reasonVisibleToSubmitter: true,
    undoable: false,
    effects: ['assignReference'],
  },
  {
    id: 'withdraw',
    label: 'Withdraw',
    from: ['draft'],
    to: 'withdrawn',
    roles: ['submitter'],
    requires: [],
    reason: 'optional',
    reasonVisibleToSubmitter: true,
    undoable: false,
  },
  {
    id: 'requestInfo',
    label: 'Request more information',
    from: ['triage', 'assessment'],
    to: 'moreInfo',
    roles: ['ba', 'admin'],
    requires: [],
    reason: 'required',
    reasonVisibleToSubmitter: true,
    undoable: true,
  },
  {
    id: 'respondInfo',
    label: 'Send my answers',
    from: ['moreInfo'],
    to: { previous: true },
    roles: ['submitter'],
    // Round 1 stays editable while the request waits, so the reply also needs round 1 whole: a question the requester blanked or
    // opened (a follow-up of one of their answers) must not go back to staff unanswered.
    requires: [{ viewComplete: INFO_RESPONSE_VIEW_ID }, { viewComplete: ROUND1_VIEW_ID }, { followUpsAnswered: true }],
    reason: 'none',
    reasonVisibleToSubmitter: true,
    undoable: false,
  },
  {
    id: 'startAssessment',
    label: 'Start assessment',
    from: ['triage'],
    to: 'assessment',
    roles: ['ba', 'admin'],
    requires: [{ viewComplete: ROUND2_VIEW_ID }],
    reason: 'none',
    reasonVisibleToSubmitter: true,
    undoable: true,
    effects: ['computeRouting'],
  },
  {
    id: 'backToTriage',
    label: 'Back to triage',
    from: ['assessment'],
    to: 'triage',
    roles: ['ba', 'admin'],
    requires: [],
    reason: 'required',
    reasonVisibleToSubmitter: true,
    undoable: false,
  },
  {
    id: 'disqualify',
    label: 'Disqualify',
    from: ['triage', 'assessment'],
    to: 'disqualified',
    roles: ['ba', 'admin'],
    requires: [],
    reason: 'required',
    reasonVisibleToSubmitter: true,
    undoable: true,
  },
  {
    id: 'sendToDomains',
    label: 'Send to domain review',
    from: ['assessment'],
    to: 'domainReview',
    roles: ['ba', 'admin'],
    requires: [{ viewComplete: ROUND3_VIEW_ID }, { routingDetermined: true }, { minRoutedDomains: 1 }],
    reason: 'none',
    reasonVisibleToSubmitter: true,
    undoable: false,
    effects: ['computeRouting', 'openDomainReviews'],
  },
  {
    id: 'backToAssessment',
    label: 'Back to assessment',
    from: ['domainReview'],
    to: 'assessment',
    roles: ['ba', 'admin'],
    requires: [],
    reason: 'required',
    reasonVisibleToSubmitter: true,
    undoable: false,
  },
  {
    id: 'toGovernance',
    label: 'Send to governance',
    from: ['domainReview'],
    to: 'governance',
    roles: ['ba', 'admin'],
    // A domain whose routing is still undecided is not "routed", so it would never block governance by itself.
    requires: [{ routingDetermined: true }, { allRoutedSignedOff: true }, { noOpenMisrouteFlags: true }],
    reason: 'none',
    reasonVisibleToSubmitter: true,
    undoable: false,
  },
  {
    id: 'recordDecision',
    label: 'Record decision',
    from: ['governance'],
    to: 'decided',
    roles: ['ba', 'admin'],
    requires: [{ viewComplete: GOVERNANCE_VIEW_ID }, { routingDetermined: true }, { allRoutedSignedOff: true }, { noOpenMisrouteFlags: true }],
    reason: 'none',
    reasonVisibleToSubmitter: true,
    undoable: false,
    effects: ['closeDomainReviews'],
  },
  {
    id: 'reopen',
    label: 'Reopen',
    from: ['decided', 'disqualified'],
    to: 'assessment',
    roles: ['admin'],
    requires: [],
    reason: 'required',
    reasonVisibleToSubmitter: true,
    undoable: false,
  },
];

export const WORKFLOW: WorkflowDefinition = { initial: 'draft', stages: STAGES, transitions: TRANSITIONS };

// ── domain request types (ARCH-domain-request-types §4.4) ──
// The same stages and transitions by id, without the assessment stage and round 3: a business analyst answers round 2
// in triage and sends the request straight to the type's domain review. Built by copying Innovation's objects, so the
// wording and permissions stay in one place.
const DROPPED_STAGES: readonly string[] = [STAGE_IDS.assessment];
const DROPPED_TRANSITIONS: readonly string[] = ['startAssessment', 'backToAssessment'];

const withoutAssessment = (from: string[]): string[] => [...new Set(from.map((s) => (s === STAGE_IDS.assessment ? STAGE_IDS.triage : s)))];

export function domainWorkflow(): WorkflowDefinition {
  const stages = STAGES.filter((s) => !DROPPED_STAGES.includes(s.id)).map((s) => structuredClone(s));
  const transitions = TRANSITIONS.filter((t) => !DROPPED_TRANSITIONS.includes(t.id)).map((t): Transition => {
    const c = structuredClone(t);
    c.from = withoutAssessment(c.from);
    if (c.to === STAGE_IDS.assessment) c.to = STAGE_IDS.triage;
    // Round 3 does not exist here; round 2 is the analyst's one form.
    c.requires = c.requires.filter((r) => !('viewComplete' in r) || r.viewComplete !== ROUND3_VIEW_ID);
    // Domain review goes back to triage (it used to go back to assessment, and triage sat before it).
    if (c.id === 'backToTriage') c.from = [STAGE_IDS.domainReview];
    if (c.id === 'sendToDomains') c.requires = [{ viewComplete: ROUND2_VIEW_ID }, ...c.requires];
    return c;
  });
  return { initial: WORKFLOW.initial, stages, transitions };
}
