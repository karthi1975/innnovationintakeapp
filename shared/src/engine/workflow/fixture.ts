// Test fixture: a small definition that follows the ARCH stage and transition tables. Not the seed.
import type { Definition, Question, Role, Stage, Transition, View } from '../../definitions/types.ts';
import type { AuthContext, HistoryEvent } from '../../ports/models.ts';
import type { WorkflowSubmission } from './types.ts';

const q = (id: string, type: Question['type'], extra: Partial<Question> = {}): Question => ({
  id,
  sectionId: 's1',
  label: `Label of ${id}`,
  type,
  groups: [1],
  required: true,
  ...extra,
});

const questions: Question[] = [
  q('basics.title', 'shortText'),
  q('basics.usesAI', 'yesNo'),
  q('basics.involvesPHI', 'yesNo'),
  q('fact.a', 'yesNo'),
  q('r3.note', 'longText'),
  q('info.response', 'longText'),
  q('gov.body', 'singleChoice', { options: [{ id: 'DEC', label: 'DEC' }] }),
  q('gov.decision', 'singleChoice', {
    options: [
      { id: 'approved', label: 'Approved' },
      { id: 'conditions', label: 'Approved with conditions' },
    ],
  }),
  q('gov.conditions', 'longText', { visibleWhen: { eq: [{ answer: 'gov.decision' }, 'conditions'] } }),
];

const v = (id: string, questionIds: string[]): View => ({
  id,
  title: id,
  questionIds,
  layout: { kind: 'paged', chunkBy: 'question', outline: 'stepLabel', aiEntry: 'none' },
}) as unknown as View;

const views: View[] = [
  v('round1', ['basics.title', 'basics.usesAI', 'basics.involvesPHI']),
  v('round2', ['fact.a']),
  v('round3', ['r3.note']),
  v('infoResponse', ['info.response']),
  v('governanceDecision', ['gov.body', 'gov.decision', 'gov.conditions']),
];

const stage = (id: string, kind: Stage['kind'], owner: Stage['owner'], editable: Stage['editable'] = [], extra: Partial<Stage> = {}): Stage => ({
  id,
  label: `Stage ${id}`,
  kind,
  owner,
  whatHappensNext: `Next after ${id}`,
  editable,
  queue: kind === 'active',
  ...extra,
});

const stages: Stage[] = [
  stage('draft', 'draft', 'submitter', [{ viewId: 'round1', roles: ['submitter'] }]),
  stage('triage', 'active', 'ba', [{ viewId: 'round2', roles: ['ba', 'admin'] }]),
  stage('moreInfo', 'active', 'submitter', [
    { viewId: 'round1', roles: ['submitter'] },
    { viewId: 'infoResponse', roles: ['submitter'] },
  ]),
  stage('assessment', 'active', 'ba', [
    { viewId: 'round2', roles: ['ba', 'admin'] },
    { viewId: 'round3', roles: ['ba', 'admin'] },
  ]),
  stage('domainReview', 'active', 'routedDomains', [], { signOffOpen: true }),
  stage('governance', 'active', 'ba', [{ viewId: 'governanceDecision', roles: ['ba', 'admin'] }], { signOffOpen: true }),
  stage('decided', 'terminal', 'ba', [], { queue: false }),
  stage('disqualified', 'terminal', 'ba', [], { queue: false }),
  stage('withdrawn', 'terminal', 'ba', [], { queue: false }),
];

const BA_ADMIN: Role[] = ['ba', 'admin'];
const t = (
  id: string,
  from: string[],
  to: Transition['to'],
  roles: Role[],
  reason: Transition['reason'],
  undoable: boolean,
  requires: Transition['requires'] = [],
  effects: Transition['effects'] = [],
): Transition => ({ id, label: id, from, to, roles, requires, reason, reasonVisibleToSubmitter: true, undoable, effects });

const transitions: Transition[] = [
  t('submit', ['draft'], 'triage', ['submitter'], 'none', false, [{ viewComplete: 'round1' }], ['assignReference']),
  t('withdraw', ['draft'], 'withdrawn', ['submitter'], 'optional', false),
  t('requestInfo', ['triage', 'assessment'], 'moreInfo', BA_ADMIN, 'required', true),
  t('respondInfo', ['moreInfo'], { previous: true }, ['submitter'], 'none', false, [{ viewComplete: 'infoResponse' }, { followUpsAnswered: true }]),
  t('startAssessment', ['triage'], 'assessment', BA_ADMIN, 'none', true, [{ viewComplete: 'round2' }], ['computeRouting']),
  t('backToTriage', ['assessment'], 'triage', BA_ADMIN, 'required', false),
  t('disqualify', ['triage', 'assessment'], 'disqualified', BA_ADMIN, 'required', true),
  t(
    'sendToDomains',
    ['assessment'],
    'domainReview',
    BA_ADMIN,
    'none',
    false,
    [{ viewComplete: 'round3' }, { routingDetermined: true }, { minRoutedDomains: 1 }],
    ['computeRouting', 'openDomainReviews'],
  ),
  t('backToAssessment', ['domainReview'], 'assessment', BA_ADMIN, 'required', false),
  t('toGovernance', ['domainReview'], 'governance', BA_ADMIN, 'none', false, [{ allRoutedSignedOff: true }, { noOpenMisrouteFlags: true }]),
  t(
    'recordDecision',
    ['governance'],
    'decided',
    BA_ADMIN,
    'none',
    false,
    [{ viewComplete: 'governanceDecision' }, { allRoutedSignedOff: true }, { noOpenMisrouteFlags: true }],
    ['closeDomainReviews'],
  ),
  t('reopen', ['decided', 'disqualified'], 'assessment', ['admin'], 'required', false),
];

export const def: Definition = {
  typeId: 'innovation',
  version: 1,
  sections: [],
  questions,
  views,
  domains: [
    { id: 'security', label: 'Security' },
    { id: 'legal', label: 'Legal' },
  ],
  routing: {
    derivedFacts: [],
    examples: [],
    rules: [
      { domain: 'security', mode: 'computed', pass: 1, when: { isTrue: { answer: 'basics.usesAI' } }, reason: 'Security reviews AI.', reasonNotRouted: 'No AI.', source: 'fixture' },
      { domain: 'legal', mode: 'computed', pass: 1, when: { isTrue: { answer: 'basics.involvesPHI' } }, reason: 'Legal reviews PHI.', reasonNotRouted: 'No PHI.', source: 'fixture' },
    ],
  },
  workflow: { initial: 'draft', stages, transitions },
  rubrics: [
    { id: 'sec-sample', domain: 'security', status: 'sample', scale: { min: 1, max: 5, anchors: {} }, criteria: [] },
  ],
  aiTasks: [],
};

export const person = (oid: string, roles: string[] = []): AuthContext => ({ oid, name: `Name ${oid}`, email: `${oid}@x.test`, roles });
export const owner = person('u-owner');
export const otherSubmitter = person('u-other');
export const ba = person('u-ba', ['ba']);
export const ba2 = person('u-ba2', ['ba']);
export const admin = person('u-admin', ['admin']);
export const revSec = person('u-sec', ['domain:security']);
export const revLegal = person('u-legal', ['domain:legal']);

export const ROUND1 = { 'basics.title': 'A title', 'basics.usesAI': true, 'basics.involvesPHI': false };
export const ROUND2 = { 'fact.a': true };
export const ROUND3 = { 'r3.note': 'note' };
export const GOV = { 'gov.body': 'DEC', 'gov.decision': 'approved' };

export function makeSub(patch: Partial<WorkflowSubmission> = {}): WorkflowSubmission {
  return {
    id: 'sub-1',
    typeId: 'innovation',
    definitionVersion: 1,
    stage: 'draft',
    stageEnteredAt: '2026-01-01T00:00:00.000Z',
    submitter: { oid: owner.oid, name: owner.name, email: owner.email },
    title: 'A title',
    answers: { ...ROUND1 },
    extra: {},
    domainReviews: [],
    version: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    followUps: [],
    visibleAnswers: {},
    misrouteFlags: [],
    ...patch,
  };
}

export const ev = (patch: Partial<HistoryEvent>): HistoryEvent => ({
  id: 'e1',
  submissionId: 'sub-1',
  typeId: 'innovation',
  at: '2026-01-02T00:00:00.000Z',
  actor: { oid: ba.oid, name: ba.name },
  action: 'x',
  visibility: 'all',
  ...patch,
});
