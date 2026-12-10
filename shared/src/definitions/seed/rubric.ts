// SAMPLE rubric and AI task configs (D-5, D-49; open question O-3). The rubric is a placeholder:
// scoring never runs in deployed stages while its status is 'sample'.
import type { AiTaskConfig, Rubric } from '../types.ts';
import { DOMAINS } from './routing.ts';
import { GOVERNANCE_VIEW_ID, ROUND1_VIEW_ID, ROUND2_VIEW_ID, ROUND3_VIEW_ID } from './views.ts';

export const SAMPLE_RUBRIC_ID = 'sample-overall';
const SAMPLE = 'SAMPLE, not for decisions. ';

export const RUBRICS: Rubric[] = [
  {
    id: SAMPLE_RUBRIC_ID,
    domain: 'overall',
    status: 'sample',
    scale: {
      min: 1,
      max: 5,
      anchors: {
        1: 'SAMPLE: very weak',
        3: 'SAMPLE: acceptable',
        5: 'SAMPLE: very strong',
      },
    },
    criteria: [
      {
        id: 'strategicFit',
        label: 'Strategic fit',
        guidance: `${SAMPLE}How well the idea supports organizational priorities and a real, stated need.`,
        weight: 0.25,
        evidenceQuestionIds: ['strat.priorities', 'strat.problem', 'strat.category'],
      },
      {
        id: 'patientAndClinicalValue',
        label: 'Patient and clinical value',
        guidance: `${SAMPLE}How much the idea improves care, quality or patient and provider experience.`,
        weight: 0.25,
        evidenceQuestionIds: ['clin.quality', 'clin.safety', 'clin.patientExperience', 'clin.providerExperience'],
      },
      {
        id: 'financialViability',
        label: 'Financial viability',
        guidance: `${SAMPLE}How reasonable the costs are against the savings, revenue and cost of delay.`,
        weight: 0.25,
        evidenceQuestionIds: ['fin.capex', 'fin.opex', 'fin.savings', 'fin.revenue', 'fin.costOfDelay'],
      },
      {
        id: 'feasibilityAndRisk',
        label: 'Feasibility and risk',
        guidance: `${SAMPLE}How buildable and safe the idea is given its technology, data and security needs.`,
        weight: 0.25,
        evidenceQuestionIds: ['tech.integrations', 'tech.archAlignment', 'tech.dataRequirements', 'sec.phi'],
      },
    ],
  },
];

const allDomainRoles = DOMAINS.map((d) => `domain:${d.id}` as const);

export const AI_TASKS: AiTaskConfig[] = [
  {
    kind: 'prefill',
    roles: ['submitter'],
    stages: ['draft', 'moreInfo'],
    targetViewId: ROUND1_VIEW_ID,
    sourceViewIds: [ROUND1_VIEW_ID],
  },
  {
    kind: 'routingFacts',
    roles: ['ba', 'admin'],
    stages: ['triage', 'assessment'],
    targetViewId: ROUND2_VIEW_ID,
    sourceViewIds: [ROUND1_VIEW_ID, ROUND2_VIEW_ID],
  },
  {
    kind: 'domainScore',
    roles: ['ba', 'admin', ...allDomainRoles],
    stages: ['domainReview'],
    sourceViewIds: [ROUND1_VIEW_ID, ROUND2_VIEW_ID, ROUND3_VIEW_ID],
    rubricId: SAMPLE_RUBRIC_ID,
  },
  {
    kind: 'committeeSummary',
    roles: ['ba', 'admin'],
    stages: ['governance'],
    targetViewId: GOVERNANCE_VIEW_ID,
    sourceViewIds: [ROUND1_VIEW_ID, ROUND2_VIEW_ID, ROUND3_VIEW_ID],
  },
  {
    kind: 'followUps',
    roles: ['ba', 'admin'],
    stages: ['triage', 'assessment'],
    sourceViewIds: [ROUND1_VIEW_ID, ROUND2_VIEW_ID, ROUND3_VIEW_ID],
    maxItems: 5,
  },
];
