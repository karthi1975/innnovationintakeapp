// Tests for the eight domain request types (ARCH-domain-request-types §3, §4, §5; task T3).
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { runRoutingExamples } from '../../engine/routing/examples.ts';
import { lintDefinition } from '../../lint/index.ts';
import type { Definition, Question } from '../types.ts';
import {
  BANK_QUESTIONS,
  BASICS_QUESTIONS,
  DOMAIN_TYPE_DEFINITIONS,
  DOMAIN_TYPE_SPECS,
  DRAFT_QUESTION_SET_LABEL,
  FACT_QUESTIONS,
  GOVERNANCE_QUESTIONS,
  INFO_QUESTIONS,
  INNOVATION_DEFINITION,
  PUBLISH_ON_SEED,
  STAGES,
  TRANSITIONS,
  WORKFLOW,
  composeDomainDefinition,
  domainTypeDescription,
  domainWorkflow,
  type DomainTypeSpec,
} from './index.ts';
import { DOMAIN_TYPE_PURPOSES } from './domainTypes.ts';

// The twelve ids the API serves (`backend/src/usecases/submissions/supported.ts`); shared cannot import the backend.
const SUPPORTED_TRANSITIONS = [
  'submit', 'withdraw', 'respondInfo', 'requestInfo', 'startAssessment', 'backToTriage', 'disqualify', 'sendToDomains',
  'backToAssessment', 'toGovernance', 'recordDecision', 'reopen',
];

const OPENING = ['basics.title', 'basics.description', 'strat.sponsor'];
const IRQ_IDS = [
  'departmentHead', 'itSupport', 'entities', 'importance', 'recoveryTime', 'recoveryPoint', 'administrators', 'signedContract', 'inProduction',
  'interfaces', 'onUniversityProperty', 'dataEntry', 'userCount', 'userTypes', 'architecture', 'recordCount',
  'restrictedPii', 'restrictedPhi', 'restrictedPci', 'restrictedFinancial', 'restrictedDonor', 'restrictedAuthentication',
  'sensitiveIp', 'sensitiveDnpaai', 'sensitiveEmployee', 'sensitiveStudent', 'sensitiveLitigation', 'sensitiveContracts', 'sensitiveBuilding',
  'encryptAtRest', 'transmitOutside', 'cloudService', 'sensitiveInNonProd',
  'regContractual', 'regCui', 'regFedramp', 'regFerpa', 'regFisma', 'regHipaa', 'regPciDss', 'regOther',
  'maintainedBy', 'configuredBy', 'operatingSystems', 'systemKind', 'outsourcedDevelopment',
  'usesSso', 'createsLogs', 'environmentsSeparated', 'backupsPerRequirements', 'backupsInPlace',
].map((k) => `irq.${k}`);

/** §3, typed out here on purpose: the test must not read the lists from the specs it checks. */
const EXPECTED: Record<string, { round1: string[]; round2: string[]; domain: string }> = {
  edw: {
    domain: 'data',
    round1: [
      ...OPENING, 'strat.problem', 'door.inScope', 'door.usersSupported', 'door.customerLocation', 'door.needsData', 'door.needsUHealthData',
      'door.dataSources', 'door.accessDuration', 'door.historicalData', 'door.dataPurpose', 'door.deliverInEpic', 'door.realTime', 'basics.usesAI',
      'door.researchOrGrant', 'door.irbApproved', 'door.thirdPartySharing', 'door.dataLocation', 'door.retainForRetirement',
    ],
    round2: ['fact.newNonPublicDataAccess'],
  },
  security: {
    domain: 'security',
    round1: ['basics.title', 'basics.description', ...IRQ_IDS, 'strat.sponsor'],
    round2: ['fact.existingServiceScope', 'sec.riskClass'],
  },
  applications: {
    domain: 'applications',
    round1: [
      ...OPENING, 'lbc.owners', 'lbc.stakeholders', 'lbc.hypothesis', 'lbc.outcomeHypothesis', 'lbc.leadingIndicators', 'door.inScope', 'door.outOfScope',
      'ops.reliability', 'tech.scalability', 'lbc.mvpFeatures', 'lbc.additionalFeatures', 'basics.beneficiaries', 'tech.integrations', 'tech.archAlignment',
      'strat.areas', 'ops.support', 'ops.maintenance', 'ops.ownership', 'lbc.mvpCost', 'fin.capex', 'fin.opex', 'fin.savings', 'fin.revenue', 'fin.roi',
      'fin.alternatives', 'lbc.sequencing', 'lbc.notes',
    ],
    round2: ['fact.isApplication', 'fact.hasIntegration', 'fact.featureWorkOnUniversityApps'],
  },
  architecture: {
    domain: 'architecture',
    round1: OPENING,
    round2: [
      'fact.existingSolution', 'fact.requiresDesign', 'tech.effort', 'tech.maturity', 'tech.integrations', 'tech.archAlignment', 'tech.scalability',
      'tech.techDebt', 'tech.infrastructure', 'tech.dataRequirements',
    ],
  },
  compliance: {
    domain: 'compliance',
    round1: OPENING,
    round2: ['fact.existingServiceScope', 'fact.selfHosted', 'sec.phi', 'sec.regulatory', 'sec.dataClassification', 'sec.auditability'],
  },
  legal: {
    domain: 'legal',
    round1: OPENING,
    round2: ['fact.existingServiceScope', 'fact.hasAgreement', 'sec.legalComplexity'],
  },
  ai: {
    domain: 'ai',
    round1: [...OPENING, 'basics.usesAI', 'basics.aiPurpose'],
    round2: ['fact.usesAI', 'risk.aiReliance', 'sec.aiExplainability'],
  },
  projectManagement: {
    domain: 'projectManagement',
    round1: OPENING,
    round2: [
      'fact.estimatedHours', 'tech.effort', 'risk.delivery', 'risk.unprovenTech', 'risk.performance', 'risk.adverseOutcomes', 'risk.misuse', 'risk.aiReliance',
      'risk.adoptionResistance', 'risk.changeMgmt', 'risk.financial', 'ops.support', 'ops.ownership', 'ops.maintenance', 'ops.reliability', 'ops.dr',
      'ops.vendorLockIn',
    ],
  },
};
const TYPE_IDS = ['security', 'compliance', 'legal', 'architecture', 'edw', 'applications', 'ai', 'projectManagement'];
const COUNTS: Record<string, [number, number]> = {
  edw: [21, 1], security: [54, 2], applications: [30, 3], architecture: [3, 10], compliance: [3, 6], legal: [3, 3], ai: [5, 3], projectManagement: [3, 17],
};

const lint = (d: Definition) => lintDefinition(d, { runRoutingExamples: (def) => runRoutingExamples(def).filter((o) => !o.passed).map((o) => ({ exampleId: o.id, message: o.diff.join('; ') })) });
const view = (d: Definition, id: string) => d.views.find((v) => v.id === id)!;
const def = (typeId: string) => DOMAIN_TYPE_DEFINITIONS.find((d) => d.typeId === typeId)!;
const nonPoolPool = new Map<string, Question>([...BASICS_QUESTIONS, ...BANK_QUESTIONS, ...FACT_QUESTIONS, ...INFO_QUESTIONS, ...GOVERNANCE_QUESTIONS].map((q) => [q.id, q]));

describe('the eight specs', () => {
  it('are the eight types, each with its own domain (EDW uses data)', () => {
    expect(DOMAIN_TYPE_SPECS.map((s) => s.typeId).sort()).toEqual([...TYPE_IDS].sort());
    for (const s of DOMAIN_TYPE_SPECS) expect(s.domainId).toBe(EXPECTED[s.typeId]!.domain);
    expect(DOMAIN_TYPE_DEFINITIONS).toHaveLength(8);
  });
});

describe.each(TYPE_IDS)('type %s', (typeId) => {
  const d = def(typeId);
  const exp = EXPECTED[typeId]!;

  it('lints with 0 errors when the routing examples run', () => {
    const r = lint(d);
    expect(r.errors, JSON.stringify(r.errors, null, 1)).toEqual([]);
  });

  it('has the round 1 and round 2 question lists of the ARCH, in order, with the ARCH counts', () => {
    expect(view(d, 'round1').questionIds).toEqual(exp.round1);
    expect(view(d, 'round2').questionIds).toEqual(exp.round2);
    expect([exp.round1.length, exp.round2.length]).toEqual(COUNTS[typeId]);
  });

  it('has only the four views, with the fixed ids the screens read', () => {
    expect(d.views.map((v) => v.id)).toEqual(['round1', 'round2', 'infoResponse', 'governanceDecision']);
    expect(view(d, 'round2').contextViewIds).toEqual(['round1']);
    expect(view(d, 'governanceDecision').contextViewIds).toEqual(['round1', 'round2']);
    expect(view(d, 'infoResponse').questionIds).toEqual(['info.response']);
    expect(view(d, 'governanceDecision').questionIds).toEqual(['gov.body', 'gov.decision', 'gov.date']);
  });

  it('orders questions by first appearance: round 1, round 2, information response, governance', () => {
    expect(d.questions.map((q) => q.id)).toEqual([...exp.round1, ...exp.round2, 'info.response', 'gov.body', 'gov.decision', 'gov.date']);
  });

  it('reuses every question object from its pool, changing only scope and dropped carry-forward', () => {
    for (const q of d.questions) {
      const src = nonPoolPool.get(q.id);
      if (src) {
        // Bank and added questions: identical, apart from a carry-forward whose source is not in this type.
        const { carryForward, ...rest } = q;
        const { carryForward: srcCf, ...srcRest } = src;
        expect(rest, q.id).toEqual(srcRest);
        if (carryForward) {
          const kept = srcCf!;
          expect(carryForward.from).toBe(kept.from);
          expect(carryForward.map).toEqual(kept.map);
        }
        if (srcCf && !carryForward) expect(d.questions.some((x) => x.id === srcCf.from), `${q.id} lost a carry-forward whose source exists`).toBe(false);
      } else {
        // Library questions: the same object with scope 'request'.
        expect(q.scope, q.id).toBe('request');
        expect(q.id).toMatch(/^(irq|door|lbc)\./);
      }
      expect(q.carryForward === undefined || d.questions.some((x) => x.id === q.carryForward!.from)).toBe(true);
    }
  });

  it('has no door questions, door requirements, rubrics or AI tasks (version 1)', () => {
    expect(d.questions.filter((q) => q.scope === 'door')).toEqual([]);
    expect(d.doorRequirements ?? []).toEqual([]);
    expect(d.documentKinds ?? []).toEqual([]);
    expect(d.doorProfiles ?? []).toEqual([]);
    expect(d.rubrics).toEqual([]);
    expect(d.aiTasks).toEqual([]);
    expect(d.typeId).toBe(typeId);
    expect(d.version).toBe(1);
  });

  it('routes only to its own domain, with two examples that pass (rule met, rule not met)', () => {
    expect(d.domains.map((x) => x.id)).toEqual([exp.domain]);
    expect(d.routing.rules.map((r) => r.domain)).toEqual([exp.domain]);
    expect(d.routing.examples).toHaveLength(2);
    expect(d.routing.examples.map((e) => e.expectRouted)).toEqual([[exp.domain], []]);
    const out = runRoutingExamples(d);
    expect(out.map((o) => o.passed)).toEqual([true, true]);
    for (const e of d.routing.examples) expect(Object.keys(e.answers).every((id) => d.questions.some((q) => q.id === id))).toBe(true);
  });

  it('shows every routing fact in round 2 so the rule can be answered', () => {
    const facts = d.questions.filter((q) => q.id.startsWith('fact.')).map((q) => q.id);
    expect(facts.length).toBeGreaterThan(0);
    for (const f of facts) expect(view(d, 'round2').questionIds).toContain(f);
  });

  it('uses only sections that its questions point to, with unique orders', () => {
    const used = new Set(d.questions.map((q) => q.sectionId));
    expect(new Set(d.sections.map((s) => s.id))).toEqual(used);
    expect(new Set(d.sections.map((s) => s.order)).size).toBe(d.sections.length);
  });

  it('uses the shared workflow ids only (subset of Innovation and of the supported transitions)', () => {
    const stageIds = new Set(WORKFLOW.stages.map((s) => s.id));
    const transitionIds = new Set(WORKFLOW.transitions.map((t) => t.id));
    for (const s of d.workflow.stages) expect(stageIds.has(s.id)).toBe(true);
    for (const t of d.workflow.transitions) {
      expect(transitionIds.has(t.id)).toBe(true);
      expect(SUPPORTED_TRANSITIONS).toContain(t.id);
    }
    expect(d.workflow.stages.map((s) => s.id)).not.toContain('assessment');
    expect(d.workflow.transitions.map((t) => t.id)).not.toContain('startAssessment');
    expect(d.workflow.transitions.map((t) => t.id)).not.toContain('backToAssessment');
  });
});

describe('type specifics', () => {
  it('Project Management keeps the derived fact its rule reads; every other type has none', () => {
    expect(def('projectManagement').routing.derivedFacts.map((f) => f.id)).toEqual(['routing.otherDomainsRouted']);
    for (const id of TYPE_IDS.filter((t) => t !== 'projectManagement')) expect(def(id).routing.derivedFacts).toEqual([]);
  });

  it('drops a carry-forward whose source is not in the type, and keeps one whose source is', () => {
    const cf = (typeId: string, qid: string) => def(typeId).questions.find((q) => q.id === qid)!.carryForward;
    expect(cf('edw', 'fact.newNonPublicDataAccess')).toBeUndefined();
    expect(cf('ai', 'fact.usesAI')).toEqual({ from: 'basics.usesAI', map: 'identity' });
    expect(cf('projectManagement', 'risk.aiReliance')).toBeUndefined();
  });

  it('Security keeps the IRQ person questions out of AI prompts', () => {
    const persons = def('security').questions.filter((q) => q.type === 'person');
    expect(persons.map((q) => q.id)).toEqual(['irq.departmentHead', 'irq.itSupport']);
    expect(persons.every((q) => q.aiExcluded === true)).toBe(true);
    expect(def('security').questions.filter((q) => q.id.startsWith('irq.'))).toHaveLength(51);
  });
});

describe('domainWorkflow', () => {
  const w = domainWorkflow();
  const t = (id: string) => w.transitions.find((x) => x.id === id)!;

  it('drops the assessment stage and the two transitions that need it', () => {
    expect(w.stages.map((s) => s.id)).toEqual(['draft', 'triage', 'moreInfo', 'domainReview', 'governance', 'decided', 'disqualified', 'withdrawn']);
    expect(w.transitions.map((x) => x.id)).toEqual([
      'submit', 'withdraw', 'requestInfo', 'respondInfo', 'backToTriage', 'disqualify', 'sendToDomains', 'toGovernance', 'recordDecision', 'reopen',
    ]);
    expect(w.initial).toBe('draft');
  });

  it('changes only from, to and requires; the rest is Innovation\'s objects', () => {
    for (const x of w.transitions) {
      const src = TRANSITIONS.find((y) => y.id === x.id)!;
      const same = (a: object) => Object.fromEntries(Object.entries(a).filter(([k]) => !['from', 'to', 'requires'].includes(k)));
      expect(same(x)).toEqual(same(src));
    }
    for (const s of w.stages) expect(s).toEqual(STAGES.find((y) => y.id === s.id));
  });

  it('wires the changed steps as the ARCH says', () => {
    expect(t('requestInfo').from).toEqual(['triage']);
    expect(t('disqualify').from).toEqual(['triage']);
    expect(t('backToTriage').from).toEqual(['domainReview']);
    expect(t('backToTriage').to).toBe('triage');
    expect(t('reopen').to).toBe('triage');
    expect(t('sendToDomains').from).toEqual(['triage']);
    expect(t('sendToDomains').to).toBe('domainReview');
    expect(t('sendToDomains').requires).toEqual([{ viewComplete: 'round2' }, { routingDetermined: true }, { minRoutedDomains: 1 }]);
    expect(t('sendToDomains').effects).toEqual(['computeRouting', 'openDomainReviews']);
    for (const id of ['submit', 'withdraw', 'respondInfo', 'toGovernance', 'recordDecision']) {
      const src = TRANSITIONS.find((y) => y.id === id)!;
      expect(t(id).from).toEqual(src.from);
      expect(t(id).to).toEqual(src.to);
      expect(t(id).requires).toEqual(src.requires);
    }
  });

  it('returns fresh copies: editing one does not change Innovation', () => {
    w.stages[0]!.label = 'changed';
    expect(STAGES[0]!.label).toBe('Draft');
    expect(domainWorkflow().stages[0]!.label).toBe('Draft');
  });
});

describe('a ninth type is data only', () => {
  const ninth: DomainTypeSpec = {
    typeId: 'ninth',
    domainId: 'legal',
    round1: ['basics.title', 'basics.description'],
    round2: ['fact.existingServiceScope', 'fact.hasAgreement', 'door.inScope'],
    exampleAnswers: {
      met: { 'fact.existingServiceScope': false, 'fact.hasAgreement': true },
      notMet: { 'fact.existingServiceScope': true, 'fact.hasAgreement': true },
    },
  };

  it('composes, lints with 0 errors and passes its examples, with no code change', () => {
    const d = composeDomainDefinition(ninth);
    expect(d.typeId).toBe('ninth');
    expect(lint(d).errors).toEqual([]);
    expect(runRoutingExamples(d).every((o) => o.passed)).toBe(true);
    expect(d.questions.find((q) => q.id === 'door.inScope')!.scope).toBe('request');
  });

  it('is pure: composing twice gives equal results, and the specs are not changed', () => {
    const before = JSON.stringify(ninth);
    expect(composeDomainDefinition(ninth)).toEqual(composeDomainDefinition(ninth));
    expect(JSON.stringify(ninth)).toBe(before);
  });

  it('refuses an unknown question id and an unknown domain in plain words', () => {
    expect(() => composeDomainDefinition({ ...ninth, round1: ['no.such'] })).toThrow(/no\.such/);
    expect(() => composeDomainDefinition({ ...ninth, domainId: 'nowhere' })).toThrow(/nowhere/);
  });
});

describe('labelled draft (ARCH §5)', () => {
  it('every type has a purpose line and a description that ends with the draft label', () => {
    expect(DRAFT_QUESTION_SET_LABEL).toBe('Draft question set from the reference documents, for feedback.');
    for (const id of TYPE_IDS) {
      expect(DOMAIN_TYPE_PURPOSES[id], id).toBeTruthy();
      expect(domainTypeDescription(id)).toBe(`${DOMAIN_TYPE_PURPOSES[id]} ${DRAFT_QUESTION_SET_LABEL}`);
    }
    expect(domainTypeDescription('edw')).toBe(
      'Evaluates data needs, availability, and integration with the Enterprise Data Warehouse. Draft question set from the reference documents, for feedback.',
    );
  });

  it('PUBLISH_ON_SEED lists the eight types and nothing else', () => {
    expect([...PUBLISH_ON_SEED].sort()).toEqual([...TYPE_IDS].sort());
  });
});

describe('privacy and copyright', () => {
  it('contains no email-shaped text', () => {
    expect(JSON.stringify(DOMAIN_TYPE_DEFINITIONS)).not.toMatch(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
  });
});

describe('Innovation is untouched', () => {
  // Re-pinned on 2026-12-22 for D-90 (the four governance outcomes, no conditions question) and on 2026-12-23 for the full review
  // (R5: respondInfo needs round 1 complete; R11: toGovernance and recordDecision need a settled routing). Any later change shows here on purpose.
  it('INNOVATION_DEFINITION serializes exactly as before this change', () => {
    const hash = createHash('sha256').update(JSON.stringify(INNOVATION_DEFINITION)).digest('hex');
    expect(hash).toBe('1cb7e401edf226c041a5cee5d2424ab9d345e21e0b3fb06af53f2641779f4784');
  });

  it('its workflow is still built from the exported stages and transitions', () => {
    expect(INNOVATION_DEFINITION.workflow.stages).toBe(STAGES);
    expect(INNOVATION_DEFINITION.workflow.transitions).toBe(TRANSITIONS);
    expect(INNOVATION_DEFINITION.workflow.stages.map((s) => s.id)).toContain('assessment');
  });
});

describe('no AI entry without a prefill task', () => {
  it.each(TYPE_IDS)('%s has no free-text AI entry on any view', (typeId) => {
    const def = DOMAIN_TYPE_DEFINITIONS.find((d) => d.typeId === typeId)!;
    expect(def.aiTasks.some((t) => t.kind === 'prefill')).toBe(false);
    for (const v of def.views) if (v.layout.kind === 'paged') expect(v.layout.aiEntry).toBe('none');
  });
  it('Innovation keeps its free-text AI entry', () => {
    const round1 = INNOVATION_DEFINITION.views.find((v) => v.id === 'round1')!;
    expect(round1.layout.kind === 'paged' && round1.layout.aiEntry).toBe('freeText');
  });
});
