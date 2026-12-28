// The words of every PDF: a status in words, dates as people write them in the US, no sentence ended twice, and no heading or label left alone at the foot of a page.
import type { SubmitterView } from '@intake/shared/policy/project';
import { describe, expect, it } from 'vitest';
import { textOf } from '../../test/pdfText.ts';
import type { PinnedDefinition } from '../../services/typesService.ts';
import { requirementView } from '../../test/fakeDoorsApi.ts';
import { baseDefinition } from './pdfCommon.ts';
import { requestPdfDefinition, staffRequestExport, submitterRequestExport } from './requestExport.ts';

const definition = {
  sections: [],
  questions: [{ id: 'a', label: 'A?', type: 'shortText' }],
  views: [{ id: 'round1', title: 'Idea', questionIds: ['a'] }],
} as unknown as PinnedDefinition;
const meta = { reference: 'INN-2026-0007', requestTitle: 'Shorter waits', sample: false, exportedBy: 'Sam Ortiz', exportedOn: '2026-03-10T09:00:00.000Z' };
const view = (over: Partial<SubmitterView> = {}): SubmitterView =>
  ({
    id: 'R1',
    reference: 'INN-2026-0007',
    title: 'Shorter waits',
    typeId: 'innovation',
    stage: { id: 'domainReview', label: 'In domain review' },
    stageEnteredAt: '2026-01-03T00:00:00.000Z',
    whatHappensNext: 'Each IT domain reviews it.',
    stageStrip: [],
    owner: { name: 'Sam Ortiz' },
    answers: {},
    routing: [{ domain: 'security', label: 'Security', routed: true, reason: 'The request says Yes.' }],
    resolvedMisrouteFlags: [],
    domainReviews: [
      { domain: 'security', label: 'Security', status: 'signedOff', reviewer: 'Dana Cho', signedOffAt: '2026-10-25T10:00:00.000Z', comment: 'Only the users table.' },
    ],
    scores: [],
    attachments: [],
    history: [],
    ...over,
  }) as SubmitterView;
const door = (state: string) =>
  ({
    requirementId: `r-${state}`,
    domain: 'security',
    label: `Requirement ${state.length}`,
    kind: 'questions',
    state,
    reason: '',
    nothingSaved: false,
    content: undefined,
  }) as never;
const textFor = (v: SubmitterView): string => textOf(requestPdfDefinition(submitterRequestExport(v, definition, 'Innovation'), meta)).join('\n');

describe('every status in words', () => {
  it('IT domain work says "Not started" and "Complete", never the code names', () => {
    const t = textFor(view({ doors: [door('notStarted'), door('complete'), door('inProgress'), door('outOfDate')] }));
    expect(t).toContain('Not started');
    expect(t).toContain('Complete');
    expect(t).toContain('In progress');
    expect(t).toContain('Out of date');
    expect(t).not.toMatch(/notStarted|inProgress|outOfDate|mayApply|notApplicable/);
  });
  it('the staff export says it too', () => {
    const doors = { requirements: [requirementView({ requirementId: 'x', kind: 'questions', label: 'Security questions', state: 'notStarted' })], answers: {} } as never;
    const record = { reference: 'INN-2026-0007', title: 'T', submitter: { name: 'Sam' }, answers: {}, domainReviews: [] } as never;
    const ex = staffRequestExport({
      record,
      definition: { questions: [], views: [], workflow: { stages: [] }, domains: [] } as never,
      typeLabel: 'Innovation',
      stageLabel: 'Triage',
      routing: { rows: [] },
      doors,
      snapshots: [],
    });
    const t = textOf(requestPdfDefinition(ex, meta)).join('\n');
    expect(t).toContain('Not started');
    expect(t).not.toContain('notStarted');
  });
});

describe('dates as people write them in the US', () => {
  it('a sign-off day is "October 25, 2026", never "25 October"', () => {
    const t = textFor(view());
    expect(t).toContain('Signed off on October 25, 2026');
    expect(t).not.toMatch(/\d{1,2} (January|February|March|April|May|June|July|August|September|October|November|December)/);
  });
});

describe('no sentence ended twice', () => {
  it('a reason or a note that ends in a full stop is not followed by another', () => {
    const t = textFor(view({ doors: [door('complete')] }));
    expect(t).not.toMatch(/\.\./);
    expect(t).toContain('Why: The request says Yes. “Only the users table.”');
  });
});

describe('no heading or label alone at the foot of a page', () => {
  const def = baseDefinition('t', [{ text: 'x' }], meta) as unknown as { pageBreakBefore?: (node: object, q: { getFollowingNodesOnPage: () => object[] }) => boolean };
  const asks = (node: object, following: number, next: object = {}): boolean =>
    def.pageBreakBefore!(node, { getFollowingNodesOnPage: () => Array.from({ length: following }, (_, i) => (i === 0 ? next : {})) });
  it('breaks before a heading or a label that has too little after it on its page', () => {
    expect(typeof def.pageBreakBefore).toBe('function');
    expect(asks({ headlineLevel: 2, style: 'h2' }, 0)).toBe(true);
    expect(asks({ style: 'label' }, 0)).toBe(true);
    expect(asks({ style: 'label' }, 1)).toBe(false);
    expect(asks({ text: 'plain' }, 0)).toBe(false);
  });
  it('a heading needs its label with it only when a label follows; a heading with one line after it stays (one page stays one page)', () => {
    const h = { headlineLevel: 2, style: 'h2' };
    expect(asks(h, 1, { text: 'One line of words.' })).toBe(false);
    expect(asks(h, 1, { text: 'A long text that may split over the page', style: 'body' })).toBe(false);
    expect(asks(h, 1, { text: 'Question', style: 'label' })).toBe(true); // its label would be alone with it
    expect(asks(h, 2, { text: 'Question', style: 'label' })).toBe(false);
  });
});
