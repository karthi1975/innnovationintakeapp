// Test helper: the smallest definition that lints clean. Tests mutate a fresh copy per rule.
import type { Definition } from '../definitions/types.ts';

export function minimalDefinition(): Definition {
  return {
    typeId: 'test',
    version: 1,
    sections: [{ id: 's1', title: 'Basics', order: 1 }],
    questions: [
      { id: 'q.name', sectionId: 's1', label: 'What is the project called?', type: 'shortText', groups: [1], required: true },
      { id: 'q.cost', sectionId: 's1', label: 'What will it cost?', type: 'money', groups: [1] },
      {
        id: 'q.kind',
        sectionId: 's1',
        label: 'What kind of work is it?',
        type: 'singleChoice',
        groups: [1],
        options: [
          { id: 'opt.a', label: 'Software' },
          { id: 'opt.b', label: 'Process' },
        ],
      },
      {
        id: 'q.tags',
        sectionId: 's1',
        label: 'Which areas apply?',
        type: 'multiChoice',
        groups: [1],
        options: [
          { id: 'tag.x', label: 'Clinical' },
          { id: 'tag.y', label: 'Research' },
        ],
      },
      { id: 'q.flag', sectionId: 's1', label: 'Is a vendor involved?', type: 'yesNo', groups: [2] },
      { id: 'q.fact', sectionId: 's1', label: 'Does it touch patient data?', type: 'yesNo', groups: [2] },
      {
        id: 'q.detail',
        sectionId: 's1',
        label: 'Tell us more about the work',
        type: 'longText',
        groups: [2],
        visibleWhen: { eq: [{ answer: 'q.kind' }, 'opt.a'] },
      },
    ],
    views: [
      { id: 'v1', title: 'Round 1', questionIds: ['q.name', 'q.cost', 'q.kind', 'q.tags'], layout: { kind: 'paged', chunkBy: 'question', outline: 'stepLabel', aiEntry: 'none' } },
      {
        id: 'v2',
        title: 'Round 2',
        questionIds: ['q.flag', 'q.fact', 'q.detail'],
        contextViewIds: ['v1'],
        layout: { kind: 'sectioned', chunkSize: 5, outline: 'side', context: ['earlierAnswers'], density: 'comfortable', aiEntry: 'none' },
      },
    ],
    domains: [
      { id: 'd1', label: 'Security' },
      { id: 'd2', label: 'Project Management' },
    ],
    routing: {
      rules: [
        { domain: 'd1', mode: 'computed', pass: 1, when: { isTrue: { answer: 'q.fact' } }, reason: 'Patient data is involved.', reasonNotRouted: 'No patient data.', source: 'test' },
        { domain: 'd2', mode: 'manual', pass: 1, factIds: ['q.flag'], notice: 'A BA decides.', source: 'test' },
      ],
      derivedFacts: [{ id: 'routing.count', kind: 'countRoutedDomains', pass: 1 }],
      examples: [{ id: 'ex1', label: 'Patient data goes to Security', answers: { 'q.fact': true }, expectRouted: ['d1'] }],
    },
    workflow: {
      initial: 'draft',
      stages: [
        { id: 'draft', label: 'Draft', kind: 'draft', owner: 'submitter', whatHappensNext: 'Submit it.', editable: [{ viewId: 'v1', roles: ['submitter'] }], queue: false },
        { id: 'review', label: 'In review', kind: 'active', owner: 'routedDomains', whatHappensNext: 'Reviewers decide.', editable: [], signOffOpen: true, queue: true },
        { id: 'done', label: 'Done', kind: 'terminal', owner: 'ba', whatHappensNext: 'Nothing.', editable: [], queue: false },
      ],
      transitions: [
        { id: 'submit', label: 'Submit', from: ['draft'], to: 'review', roles: ['submitter'], requires: [{ viewComplete: 'v1' }], reason: 'none', reasonVisibleToSubmitter: true, undoable: false, effects: ['computeRouting', 'openDomainReviews'] },
        { id: 'approve', label: 'Approve', from: ['review'], to: 'done', roles: ['ba', 'domain:d1'], requires: [{ routingDetermined: true }], reason: 'optional', reasonVisibleToSubmitter: true, undoable: true },
        { id: 'return', label: 'Send back', from: ['review'], to: 'draft', roles: ['ba'], requires: [], reason: 'required', reasonVisibleToSubmitter: true, undoable: true },
      ],
    },
    rubrics: [
      {
        id: 'r1',
        domain: 'd1',
        status: 'sample',
        scale: { min: 1, max: 5, anchors: { 1: 'Poor', 5: 'Strong' } },
        criteria: [
          { id: 'c1', label: 'Clarity', guidance: 'Is it clear?', weight: 0.5, evidenceQuestionIds: ['q.name'] },
          { id: 'c2', label: 'Impact', guidance: 'Is it useful?', weight: 0.5, evidenceQuestionIds: ['q.detail'] },
        ],
      },
    ],
    aiTasks: [{ kind: 'prefill', roles: ['submitter'], stages: ['draft'], sourceViewIds: ['v1'], targetViewId: 'v2' }],
  };
}
