// Views and layouts (D-1, D-22, ADR-12). Round membership follows the source groups:
// round 2 = group 2, round 3 = group 3, questions tagged 2 and 3 appear in both and carry forward as one answer.
import type { SectionedLayout, View } from '../types.ts';
import { BANK_QUESTIONS } from './bank.ts';
import { FACT_QUESTIONS, GOVERNANCE_QUESTIONS, INFO_QUESTIONS } from './added.ts';

const inGroup = (group: number): string[] => BANK_QUESTIONS.filter((q) => q.groups.includes(group)).map((q) => q.id);

const staffLayout = (aiEntry: SectionedLayout['aiEntry']): SectionedLayout => ({
  kind: 'sectioned',
  chunkSize: 5,
  outline: 'side',
  context: ['earlierAnswers', 'routing'],
  density: 'compact',
  aiEntry,
});

export const ROUND1_VIEW_ID = 'round1';
export const ROUND2_VIEW_ID = 'round2';
export const ROUND3_VIEW_ID = 'round3';
export const INFO_RESPONSE_VIEW_ID = 'infoResponse';
export const GOVERNANCE_VIEW_ID = 'governanceDecision';

export const VIEWS: View[] = [
  {
    id: ROUND1_VIEW_ID,
    title: 'Your idea',
    // D-1, D-31: strat.problem is asked here, once; the BA refines it in round 2.
    // D-54: each yes/no flag is followed by its follow-up, which shows only on Yes.
    questionIds: [
      'basics.title',
      'strat.problem',
      'basics.description',
      'basics.beneficiaries',
      'strat.sponsor',
      'basics.usesAI',
      'basics.aiPurpose',
      'basics.involvesPHI',
      'basics.phiDetail',
      'basics.ideaNarrative',
    ],
    layout: { kind: 'paged', chunkBy: 'pageGroup', outline: 'stepLabel', aiEntry: 'freeText' },
  },
  {
    id: ROUND2_VIEW_ID,
    title: 'Round 2: qualify',
    questionIds: [...inGroup(2), ...FACT_QUESTIONS.map((q) => q.id)],
    contextViewIds: [ROUND1_VIEW_ID],
    layout: staffLayout('inline'),
  },
  {
    id: ROUND3_VIEW_ID,
    title: 'Round 3: assess',
    questionIds: inGroup(3),
    contextViewIds: [ROUND1_VIEW_ID, ROUND2_VIEW_ID],
    layout: staffLayout('inline'),
  },
  {
    id: INFO_RESPONSE_VIEW_ID,
    title: 'More information',
    questionIds: INFO_QUESTIONS.map((q) => q.id),
    contextViewIds: [ROUND1_VIEW_ID],
    layout: { kind: 'paged', chunkBy: 'pageGroup', outline: 'stepLabel', aiEntry: 'none' },
  },
  {
    id: GOVERNANCE_VIEW_ID,
    title: 'Governance decision',
    questionIds: GOVERNANCE_QUESTIONS.map((q) => q.id),
    contextViewIds: [ROUND1_VIEW_ID, ROUND2_VIEW_ID, ROUND3_VIEW_ID],
    layout: staffLayout('none'),
  },
];
