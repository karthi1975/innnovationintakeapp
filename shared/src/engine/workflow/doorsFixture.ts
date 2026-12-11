// Test fixture shared by the door-aware workflow and policy tests: the base fixture plus door requirements.
import type { Definition, Question, View } from '../../definitions/types.ts';
import type { DoorRequirement, RequirementSettings } from '../../definitions/doors.ts';
import type { DoorsInput, RequirementProgress } from '../doors/types.ts';
import { def as baseDef, makeSub } from './fixture.ts';
import type { WorkflowSubmission } from './types.ts';

const dq = (id: string, type: Question['type'], extra: Partial<Question> = {}): Question => ({ id, sectionId: 's1', label: `Door ${id}`, type, groups: [1], required: true, scope: 'door', ...extra });
const view = (id: string, questionIds: string[]): View =>
  ({ id, title: id, questionIds, layout: { kind: 'paged', chunkBy: 'question', outline: 'stepLabel', aiEntry: 'none' } }) as unknown as View;

export const reqSettings = (patch: Partial<RequirementSettings> = {}): RequirementSettings => ({
  responsible: ['ba'],
  openIn: ['domainReview'],
  blocks: { signOff: true, transitionIds: [] },
  appliesWhen: 'always',
  submitterSees: 'status',
  ...patch,
});
const common = (id: string, domain: string, label: string, patch: Partial<RequirementSettings> = {}) =>
  ({ id, domain, label, purpose: 'Because.', status: 'active' as const, settings: reqSettings(patch), contact: null, source: 'test' });

/** Security: questions that block its sign-off. */
export const secQuestions = (patch: Partial<RequirementSettings> = {}): DoorRequirement => ({ ...common('security.q', 'security', 'Security questions', patch), kind: 'questions', viewId: 'door.sec' });
/** Security: an outside form that blocks the transition `toGovernance` only. */
export const secIrq = (patch: Partial<RequirementSettings> = {}): DoorRequirement => ({
  ...common('security.irq', 'security', 'IRQ', { blocks: { signOff: false, transitionIds: ['toGovernance'] }, ...patch }),
  kind: 'externalForm',
  system: 'ServiceNow',
  formOwner: 'ISO',
  ownerContact: null,
  helpContact: null,
  formUrl: null,
  referenceLabel: 'Request number',
  statusOptions: [
    { id: 'notStarted', label: 'Not started' },
    { id: 'completed', label: 'Completed' },
  ],
  completeStatusIds: ['completed'],
  carryOver: [],
});
/** Legal: a document that blocks its sign-off. */
export const legalDoc = (patch: Partial<RequirementSettings> = {}): DoorRequirement => ({ ...common('legal.doc', 'legal', 'Contract', patch), kind: 'requiredDocument', documentKindId: 'contract', minFiles: 1, allowRecordedElsewhere: false });

export const mkDef = (reqs: DoorRequirement[]): Definition => ({
  ...baseDef,
  questions: [...baseDef.questions, dq('door.sec', 'longText'), dq('door.sec2', 'longText', { required: false })],
  views: [...baseDef.views, view('door.sec', ['door.sec', 'door.sec2'])],
  doorRequirements: reqs,
  documentKinds: [],
});

export const mkDoors = (patch: Partial<DoorsInput> = {}, answers: DoorsInput['doorAnswers']['answers'] = {}): DoorsInput => ({
  doorAnswers: { answers, answerMeta: {}, visibleAnswers: {}, answerRevs: {}, version: 1 },
  progress: [],
  snapshots: [],
  taggedAttachments: [],
  ...patch,
});

export const waived = (requirementId: string, domain: string): RequirementProgress => ({
  requirementId,
  domain,
  waiver: { reason: 'Not needed for this pilot', by: { oid: 'u-ba', name: 'BA' }, at: '2026-02-01T00:00:00.000Z' },
  version: 1,
});

/** A request in domain review, routed to Security (and to Legal when `phi`). Reviews are opened, not signed. */
export function inReview(phi = false, patch: Partial<WorkflowSubmission> = {}): WorkflowSubmission {
  return makeSub({
    stage: 'domainReview',
    answers: { 'basics.title': 'A title', 'basics.usesAI': true, 'basics.involvesPHI': phi },
    domainReviews: [
      { domain: 'security', status: 'awaiting', openedAt: '2026-01-02T00:00:00.000Z' },
      ...(phi ? [{ domain: 'legal', status: 'awaiting' as const, openedAt: '2026-01-02T00:00:00.000Z' }] : []),
    ],
    ...patch,
  });
}
