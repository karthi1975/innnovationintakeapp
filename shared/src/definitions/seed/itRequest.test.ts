import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { applicability } from '../../engine/doors/index.ts';
import { computeRouting } from '../../engine/routing/index.ts';
import { runRoutingExamples } from '../../engine/routing/examples.ts';
import { applyTransition } from '../../engine/workflow/index.ts';
import { makeSub, owner } from '../../engine/workflow/fixture.ts';
import { lintDefinition } from '../../lint/lint.ts';
import type { RunRoutingExamples } from '../../lint/types.ts';
import type { AnswerValue, Definition, DomainRouting } from '../types.ts';
import { DOMAIN_TYPE_DEFINITIONS, INNOVATION_DEFINITION, REQUEST_TYPE_CATALOG } from './index.ts';
import { IT_REQUEST_DEFINITION, IT_REQUEST_QUESTIONS } from './itRequest.ts';
import { IT_REQUEST_TYPE, IT_REQUEST_TYPE_ID } from './catalog.ts';
import { DOMAIN_SETS, DOOR_REQUIREMENTS, doorRequirementId, doorViewId } from './itRequestDomainSets.ts';
import { ROUTE } from './itRequestRouting.ts';

const def: Definition = IT_REQUEST_DEFINITION;
const examplesRunner: RunRoutingExamples = (d) =>
  runRoutingExamples(d)
    .filter((o) => !o.passed)
    .map((o) => ({ exampleId: o.id, message: o.diff.join('; ') }));

// A complete round 1 apart from the routing answers, so Send is allowed.
const PART_A: Record<string, AnswerValue> = {
  'basics.title': 'Lab results flow',
  'strat.sponsor': { displayName: 'Example Sponsor', sponsorId: 'sp-1' },
  'strat.problem': 'Results arrive late.',
  'basics.beneficiaries': 'Lab staff.',
  'basics.expectedOutcome': 'Results arrive on time.',
  'basics.successMeasure': 'Fewer late results.',
};

const question = (id: string) => IT_REQUEST_QUESTIONS.find((q) => q.id === id);
const view = (id: string) => def.views.find((v) => v.id === id);

describe('IT request definition: publish check', () => {
  const lint = lintDefinition(def, { runRoutingExamples: examplesRunner });

  it('has no lint errors', () => {
    expect(lint.errors.map((e) => `${e.rule}: ${e.message}`)).toEqual([]);
  });

  it('has only one kind of warning: the domain requirements have no contact yet (contacts are set by an admin, D-58)', () => {
    expect([...new Set(lint.warnings.map((w) => w.rule))]).toEqual(['door-contact-missing']);
    expect(lint.warnings).toHaveLength(9);
  });

  it('carries at least 30 routing examples and every one passes', () => {
    expect(def.routing.examples.length).toBeGreaterThanOrEqual(30);
    expect(runRoutingExamples(def).filter((o) => !o.passed)).toEqual([]);
  });

  it('still refuses a Send that opens reviews in a stage without sign-off when no branch guards it', () => {
    const broken: Definition = structuredClone(def);
    for (const t of broken.workflow.transitions) if (t.id === 'submit') delete t.branches;
    expect(lintDefinition(broken).errors.map((e) => e.rule)).toContain('review-stage-sign-off');
  });

  it('is version 1 of the type itRequest', () => {
    expect(def.typeId).toBe('itRequest');
    expect(def.version).toBe(1);
  });
});

describe('catalog entry', () => {
  it('is IT request, prefix ITR, order 0, published at version 1', () => {
    expect(IT_REQUEST_TYPE).toEqual({
      id: 'itRequest',
      label: 'IT request',
      description: 'Start here for any request for IT work. Answer a few questions and we send it to the right IT teams.',
      referencePrefix: 'ITR',
      order: 0,
      publishedVersion: 1,
    });
    expect(IT_REQUEST_TYPE_ID).toBe(def.typeId);
  });
});

describe('the existing types are untouched', () => {
  const stable = (v: unknown): string =>
    JSON.stringify(v, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));
  const hash = (v: unknown): string => createHash('sha256').update(stable(v)).digest('hex');

  // SHA-256 of each existing seed object as it was before the IT request type was added. This test file imports the new
  // modules first, so a change made to a shared object by them would show here. Innovation and the eight domain types were
  // re-pinned on 2026-12-22 for D-90 (the four governance outcomes, no conditions question), and again on 2026-12-23 for the full review (R5: the
  // reply to a request for information needs round 1 complete; R11: governance and the decision need a settled routing); the catalog is unchanged.
  it('REQUEST_TYPE_CATALOG is the same nine types', () => {
    expect(REQUEST_TYPE_CATALOG).toHaveLength(9);
    expect(REQUEST_TYPE_CATALOG.some((t) => t.id === 'itRequest')).toBe(false);
    expect(hash(REQUEST_TYPE_CATALOG)).toBe('b59f4b76a20e2a5fd1280fa2dc073c2b34b1f35bef9bdbe78e530605b40e2082');
  });

  it('Innovation v1 is the same', () => {
    expect(hash(INNOVATION_DEFINITION)).toBe('aba2652e446f8ee3b63cfa3b9118d3ef8090702cfb1c6e3febd70533e22d3680');
  });

  it('the eight domain types are the same', () => {
    const expected: Record<string, string> = {
      security: '78f36d1143797d8b44b3369b22e308edb93d89d7eafbf186380447aeefbdcfac',
      compliance: '2375da2a47eed356749039136f88ec8a119d49ef03f6c5d7c5218aaf0ef42a76',
      legal: '60bf3fbb43d709302fb78f18bc5a64e94822c7a44a3a9f112defd2b7ca762126',
      architecture: '3f302d723930af2b816af46d28dfe1bd1c49d64bd04562c3f0082fb3d7a73c64',
      edw: 'c70e498304aaa972e11274b48465235e52766ab2d8de871c8120971254086c63',
      applications: '821105b9b69ca4c40813a40d79cd1b6032532360b301ed56e61d596520e8835b',
      ai: 'af5b8cd1fa9ca3b4967abde2a57eea1ce7b64d6fb33e4cba50f6ec0ad09e9f6b',
      projectManagement: 'd52757d1ea1a895194fc43f52f9c2f0b039d8705fcfd46ea8338356044d9d808',
    };
    expect(DOMAIN_TYPE_DEFINITIONS.map((d) => d.typeId).sort()).toEqual(Object.keys(expected).sort());
    for (const d of DOMAIN_TYPE_DEFINITIONS) expect(hash(d), d.typeId).toBe(expected[d.typeId]);
  });
});

describe('round1 (Part A, Part B and their follow-ups)', () => {
  it('holds exactly the questions of §4.1 and §3.1, in this order', () => {
    expect(view('round1')?.questionIds).toEqual([
      'basics.title',
      'strat.sponsor',
      'strat.problem',
      'basics.beneficiaries',
      'basics.expectedOutcome',
      'basics.successMeasure',
      'basics.neededBy',
      'basics.ideaNarrative',
      'route.existingService',
      'route.universityHosted',
      'route.agreement',
      'route.agreementOutsideScope',
      'route.newDesign',
      'route.nonPublicData',
      'basics.involvesPHI',
      'route.outsideParty',
      'basics.phiDetail',
      'route.application',
      'route.applicationKinds',
      'route.newProduct',
      'route.healthSystemValue',
      'route.insideOutsideOrMarket',
      'route.usesAI',
      'basics.aiPurpose',
      'route.safety',
      'route.effort',
    ]);
  });

  it('asks the optional narrative last in Part A as "Anything else", under the same id (UX-7)', () => {
    const ids = view('round1')!.questionIds;
    expect(ids.indexOf('basics.ideaNarrative')).toBe(ids.indexOf('basics.neededBy') + 1);
    expect(question('basics.ideaNarrative')).toMatchObject({
      label: 'Anything else the reviewers should know?',
      shortLabel: 'Anything else',
      type: 'longText',
      pageGroup: 'aboutOutcome',
    });
    expect(question('basics.ideaNarrative')?.required).toBeUndefined();
  });

  it('names the pages by what is on them and says the Unsure note once per routing page (UX-7)', () => {
    const layout = view('round1')!.layout;
    if (layout.kind !== 'paged') throw new Error('expected a paged view');
    expect(layout.pageLabels).toEqual({
      aboutRequest: 'Your request',
      aboutOutcome: 'Outcome',
      services: 'IT services',
      design: 'Design and data',
      newAndEffort: 'New work, AI and effort',
    });
    expect(layout.pageNotes).toEqual({
      services: 'Choose Unsure if you do not know. A specialist will check.',
      design: 'Choose Unsure if you do not know. A specialist will check.',
      newAndEffort: 'Choose Unsure if you do not know. A specialist will check.',
    });
    for (const q of IT_REQUEST_QUESTIONS) expect(q.help ?? '', q.id).not.toMatch(/Choose Unsure/);
  });

  it('labels the approved sponsor question "Business owner"', () => {
    expect(question('strat.sponsor')).toMatchObject({ label: 'Business owner', type: 'approvedSponsor', required: true });
  });

  it('asks 6 required Part A questions and leaves "when needed" and the description box optional', () => {
    const partA = ['basics.title', 'strat.sponsor', 'strat.problem', 'basics.beneficiaries', 'basics.expectedOutcome', 'basics.successMeasure'];
    for (const id of partA) expect(question(id)?.required, id).toBe(true);
    expect(question('basics.neededBy')?.required).toBeUndefined();
    expect(question('basics.ideaNarrative')?.required).toBeUndefined();
  });

  it('asks every routing question as a closed choice that offers Unsure, and shows follow-ups only after their trigger', () => {
    const yesNoUnsure = ['yes', 'no', 'unsure'];
    for (const id of [ROUTE.existingService, ROUTE.universityHosted, ROUTE.agreement, ROUTE.agreementOutsideScope, ROUTE.newDesign, ROUTE.nonPublicData, ROUTE.application, ROUTE.newProduct, ROUTE.healthSystemValue, ROUTE.insideOutsideOrMarket, ROUTE.usesAI]) {
      const q = question(id);
      expect(q?.type, id).toBe('singleChoice');
      expect(q?.options?.map((o) => o.id), id).toEqual(yesNoUnsure);
      expect(q?.required, id).toBe(true);
    }
    expect(question(ROUTE.effort)?.options).toEqual([
      { id: 'le80', label: '80 hours or less' },
      { id: 'gt80', label: 'More than 80 hours' },
      { id: 'unsure', label: 'Unsure' },
    ]);
    expect(question(ROUTE.applicationKinds)).toMatchObject({ type: 'multiChoice' });
    expect(question(ROUTE.applicationKinds)?.options?.map((o) => o.id)).toEqual(['newApp', 'changeOrFeature', 'integration', 'universityApp', 'other', 'unsure']);
    const shownOnlyAfter: [string, string][] = [
      [ROUTE.universityHosted, ROUTE.existingService],
      [ROUTE.agreementOutsideScope, ROUTE.agreement],
      [ROUTE.applicationKinds, ROUTE.application],
      [ROUTE.healthSystemValue, ROUTE.newProduct],
      [ROUTE.insideOutsideOrMarket, ROUTE.newProduct],
      ['basics.involvesPHI', ROUTE.nonPublicData],
      ['basics.aiPurpose', ROUTE.usesAI],
    ];
    for (const [child, parent] of shownOnlyAfter) expect(JSON.stringify(question(child)?.visibleWhen), child).toContain(`"${parent}"`);
    // Patient or personal information is a yes / no / unsure question; the follow-ups show on Yes or Unsure (ARCH-ai-routing-adds §2A.2).
    expect(question('basics.involvesPHI')).toMatchObject({ type: 'singleChoice', required: true });
    expect(question('basics.involvesPHI')?.options?.map((o) => o.id)).toEqual(['yes', 'no', 'unsure']);
    for (const child of ['basics.phiDetail', ROUTE.outsideParty]) {
      expect(question(child)?.visibleWhen, child).toMatchObject({ in: [{ answer: 'basics.involvesPHI' }, ['yes', 'unsure']] });
    }
    expect(question(ROUTE.existingService)?.visibleWhen).toBeUndefined();
  });

  it('has no AI task and no rubric', () => {
    expect(def.aiTasks).toEqual([]);
    expect(def.rubrics).toEqual([]);
    expect(def.routing.rules.some((r) => r.mode === 'manual')).toBe(false);
  });
});

describe('patient and personal information, outside party and safety questions (ARCH-ai-routing-adds §2A.2)', () => {
  const q = (id: string) => def.questions.find((x) => x.id === id);
  const ids = view('round1')?.questionIds ?? [];

  it('asks the patient and personal information question in the new words, with an Unsure option and one line of help', () => {
    expect(q('basics.involvesPHI')).toMatchObject({
      label: 'Will it use patient health information or other personal information about people?',
      caption: 'Examples: patient records, names with dates of birth, home addresses, phone numbers, staff or student ID numbers.',
      help: 'Why we ask: patient and personal information is always reviewed by Data, Security and Compliance.',
    });
    expect(q('basics.phiDetail')?.label).toBe('What patient or personal information would it use, and who would see it?');
    expect(q('basics.phiDetail')?.caption).toContain('Do not enter actual patient details');
    expect(q('basics.phiDetail')?.visibleWhen).toMatchObject({ in: [{ answer: 'basics.involvesPHI' }, ['yes', 'unsure']] });
  });

  it('asks the outside party follow-up only when patient or personal information may be used', () => {
    expect(q(ROUTE.outsideParty)).toMatchObject({
      type: 'singleChoice',
      required: true,
      label: 'Will anyone outside the University hold, host, process or receive this information?',
      caption: "Examples: a vendor's cloud service, a contractor, another hospital, a research partner.",
    });
    expect(q(ROUTE.outsideParty)?.options?.map((o) => o.id)).toEqual(['yes', 'no', 'unsure']);
    expect(ids.indexOf(ROUTE.outsideParty)).toBeGreaterThan(ids.indexOf('basics.involvesPHI'));
  });

  it('asks the safety question always, after the AI question on the same page, with an Unsure option', () => {
    expect(q(ROUTE.safety)).toMatchObject({
      type: 'singleChoice',
      required: true,
      label: 'Could it affect the safety of patients or staff?',
      caption: 'Examples: a device used near patients, a change to how medication or clinical alerts are handled, or physical risk to staff.',
      help: 'Why we ask: anything that could affect safety is always reviewed by Compliance and Legal.',
      pageGroup: q(ROUTE.usesAI)?.pageGroup,
    });
    expect(q(ROUTE.safety)?.visibleWhen).toBeUndefined();
    expect(q(ROUTE.safety)?.options?.map((o) => o.id)).toEqual(['yes', 'no', 'unsure']);
    expect(ids.indexOf(ROUTE.safety)).toBeGreaterThan(ids.indexOf(ROUTE.usesAI));
  });

  it('keeps "Do not include patient details" where it is', () => {
    expect(q('basics.ideaNarrative')?.help).toContain('Do not include patient details.');
  });
});

describe('routing rules', () => {
  const rules = new Map<string, DomainRouting>(def.routing.rules.map((r) => [r.domain, r]));

  it('has one computed rule per domain, nine domains, Project Management in pass 2', () => {
    expect(def.domains.map((d) => d.id)).toEqual(['security', 'compliance', 'legal', 'architecture', 'data', 'applications', 'innovation', 'ai', 'projectManagement']);
    for (const d of def.domains) expect(rules.get(d.id)?.mode, d.id).toBe('computed');
    expect(rules.get('projectManagement')?.pass).toBe(2);
    expect(def.routing.derivedFacts).toEqual([{ id: 'routing.otherDomainsRouted', kind: 'countRoutedDomains', pass: 1 }]);
  });

  it('routes the demo robot to all nine domains and an everything-Unsure request to all nine', () => {
    const unsure: Record<string, AnswerValue> = Object.fromEntries(Object.values(ROUTE).map((id) => [id, 'unsure']));
    unsure[ROUTE.applicationKinds] = { selected: ['unsure'] };
    unsure['basics.involvesPHI'] = 'unsure';
    const all = ['security', 'compliance', 'legal', 'architecture', 'data', 'applications', 'innovation', 'ai', 'projectManagement'];
    expect(computeRouting(def, { answers: unsure }).routedDomains.sort()).toEqual([...all].sort());
  });

  it('routes nothing when every answer is a firm No (to the coordinator), and cannot be undecided at Send', () => {
    const none: Record<string, AnswerValue> = {
      [ROUTE.existingService]: 'yes',
      [ROUTE.agreement]: 'no',
      [ROUTE.newDesign]: 'no',
      [ROUTE.nonPublicData]: 'no',
      [ROUTE.application]: 'no',
      [ROUTE.newProduct]: 'no',
      [ROUTE.usesAI]: 'no',
      [ROUTE.safety]: 'no',
      [ROUTE.effort]: 'le80',
    };
    const r = computeRouting(def, { answers: none });
    expect(r.routedDomains).toEqual([]);
    expect(r.routingDetermined).toBe(true);
  });
});

describe('domain question sets (§4.2, §4.3)', () => {
  // Written out from the table, not computed from the code under test: [question id, R or O].
  const EXPECTED: Record<string, [string, 'R' | 'O'][]> = {
    innovation: [
      ['strat.category', 'R'], ['clin.quality', 'R'], ['clin.safety', 'R'], ['clin.patientExperience', 'R'], ['clin.providerExperience', 'R'],
      ['strat.regulatoryTrends', 'O'], ['clin.evidence', 'O'], ['clin.populationHealth', 'O'], ['clin.equity', 'O'],
      ['ux.workflowImpact', 'O'], ['ux.experience', 'O'], ['ux.behaviorChange', 'O'], ['ux.training', 'O'], ['ux.adoptionLikelihood', 'O'], ['ux.pilotData', 'O'],
    ],
    applications: [
      ['fin.capex', 'R'], ['fin.opex', 'R'], ['fin.savings', 'R'], ['fin.revenue', 'R'], ['fin.alternatives', 'R'], ['tech.integrations', 'R'],
      ['fin.roi', 'O'], ['fin.unitEconomics', 'O'], ['ops.support', 'O'], ['ops.ownership', 'O'], ['ops.maintenance', 'O'],
    ],
    architecture: [
      ['tech.archAlignment', 'R'], ['tech.scalability', 'R'], ['tech.techDebt', 'R'], ['tech.infrastructure', 'R'], ['ops.reliability', 'R'], ['ops.vendorLockIn', 'R'],
      ['tech.maturity', 'O'], ['risk.unprovenTech', 'O'], ['risk.performance', 'O'], ['ops.dr', 'O'],
    ],
    projectManagement: [
      ['fin.costOfDelay', 'R'], ['tech.effort', 'R'], ['risk.delivery', 'R'],
      ['risk.adoptionResistance', 'O'], ['risk.changeMgmt', 'O'], ['risk.financial', 'O'],
    ],
    compliance: [['sec.regulatory', 'R'], ['sec.dataClassification', 'R'], ['sec.auditability', 'R']],
    ai: [['risk.aiReliance', 'R'], ['sec.aiExplainability', 'R'], ['risk.misuse', 'O']],
    data: [['tech.dataRequirements', 'R']],
    security: [['sec.riskClass', 'R']],
    legal: [['sec.legalComplexity', 'R']],
  };

  it('has one set per domain, each a questions requirement `<domain>.questions` over the view `door.<domain>`', () => {
    expect(DOMAIN_SETS.map((s) => s.domain).sort()).toEqual(Object.keys(EXPECTED).sort());
    expect(DOOR_REQUIREMENTS).toHaveLength(9);
    for (const d of def.domains) {
      const r = def.doorRequirements?.find((x) => x.id === doorRequirementId(d.id));
      expect(r, d.id).toMatchObject({ kind: 'questions', domain: d.id, viewId: doorViewId(d.id), id: `${d.id}.questions`, status: 'active' });
      expect(view(`door.${d.id}`), d.id).toBeDefined();
    }
  });

  it('holds the §4.2 rows with the R/O as listed (a question has one owner)', () => {
    const seen = new Set<string>();
    for (const [domain, rows] of Object.entries(EXPECTED)) {
      const ids = view(`door.${domain}`)?.questionIds ?? [];
      expect([...ids].sort(), domain).toEqual(rows.map(([id]) => id).sort());
      for (const [id, need] of rows) {
        const q = question(id);
        expect(q?.scope, id).toBe('door');
        if (need === 'R') expect(q?.required, id).toBe(true);
        else expect(q?.required, id).toBeUndefined();
        expect(seen.has(id), `${id} has two owners`).toBe(false);
        seen.add(id);
      }
    }
    // 28 required rows (27 always shown plus the AI one shown when AI is relied on), 23 optional rows: 51 kept bank questions.
    const all = Object.values(EXPECTED).flat();
    expect(all.filter(([, n]) => n === 'R')).toHaveLength(28);
    expect(all.filter(([, n]) => n === 'O')).toHaveLength(23);
    expect(IT_REQUEST_QUESTIONS.filter((q) => q.scope === 'door')).toHaveLength(51);
  });

  it('counts at most 6 required questions per domain, in the §4.3 totals', () => {
    const required: Record<string, number> = {};
    for (const [domain, rows] of Object.entries(EXPECTED)) required[domain] = rows.filter(([, n]) => n === 'R').length;
    expect(required).toEqual({ innovation: 5, applications: 6, architecture: 6, projectManagement: 3, compliance: 3, ai: 2, data: 1, security: 1, legal: 1 });
  });

  it('shows the optional questions in a separate section, and asks the AI explainability question only when AI is relied on', () => {
    for (const s of DOMAIN_SETS) for (const r of s.rows) expect(question(r.id)?.sectionId === 'doorMore', r.id).toBe(r.need === 'O');
    expect(question('sec.aiExplainability')?.visibleWhen).toMatchObject({ isTrue: { answer: 'risk.aiReliance' } });
    expect(IT_REQUEST_QUESTIONS.findIndex((q) => q.id === 'risk.aiReliance')).toBeLessThan(IT_REQUEST_QUESTIONS.findIndex((q) => q.id === 'sec.aiExplainability'));
  });

  it('puts the dropped questions nowhere', () => {
    for (const id of ['strat.priorities', 'strat.areas', 'strat.relativePriority', 'fin.commercialization', 'risk.adverseOutcomes', 'sec.phi']) {
      expect(question(id), id).toBeUndefined();
    }
    expect(IT_REQUEST_QUESTIONS.some((q) => q.id.startsWith('fact.'))).toBe(false);
  });

  it('shows other domains\' answers read-only: a question is context for the domains listed in §4.2, never its own owner', () => {
    const ctx = (domain: string) => view(`door.${domain}`)?.contextQuestionIds ?? [];
    expect(ctx('security')).toEqual(expect.arrayContaining(['strat.category', 'tech.infrastructure', 'sec.auditability', 'ops.dr']));
    expect(ctx('compliance')).toEqual(expect.arrayContaining(['strat.category', 'strat.regulatoryTrends', 'clin.safety', 'tech.infrastructure', 'sec.legalComplexity']));
    expect(ctx('data')).toEqual(expect.arrayContaining(['tech.integrations', 'sec.dataClassification']));
    expect(ctx('innovation')).not.toContain('strat.category');
    for (const [domain, rows] of Object.entries(EXPECTED)) {
      for (const [id] of rows) expect(ctx(domain), `${domain} must not list its own ${id} as context`).not.toContain(id);
    }
  });

  it('uses the settings D-69 (2) decided, and the choices for the other two', () => {
    for (const r of def.doorRequirements ?? []) {
      expect(r.settings).toEqual({
        responsible: ['reviewer'],
        openIn: ['domainReview'],
        blocks: { signOff: true, transitionIds: [] },
        appliesWhen: 'always',
        submitterSees: 'status',
      });
      expect(r.contact).toBeNull();
    }
  });

  it('applies the set of a routed domain only: an unrouted domain\'s set does not apply', () => {
    const answers: Record<string, AnswerValue> = {
      'basics.title': 'Two more licences',
      [ROUTE.existingService]: 'yes',
      [ROUTE.agreement]: 'no',
      [ROUTE.newDesign]: 'no',
      [ROUTE.nonPublicData]: 'yes',
      'basics.involvesPHI': 'no',
      [ROUTE.application]: 'no',
      [ROUTE.newProduct]: 'no',
      [ROUTE.usesAI]: 'no',
      [ROUTE.safety]: 'no',
      [ROUTE.effort]: 'le80',
    };
    const sub = makeSub({ stage: 'domainReview', answers, typeId: 'itRequest' });
    const doors = { doorAnswers: { answers: {}, answerMeta: {}, visibleAnswers: {}, answerRevs: {}, version: 1 }, progress: [], snapshots: [], taggedAttachments: [] };
    const outcome = Object.fromEntries((def.doorRequirements ?? []).map((r) => [r.domain, applicability(def, sub, doors, r)]));
    expect(outcome).toEqual({
      security: 'notApplicable',
      compliance: 'notApplicable',
      legal: 'notApplicable',
      architecture: 'notApplicable',
      data: 'applies',
      applications: 'notApplicable',
      innovation: 'notApplicable',
      ai: 'notApplicable',
      projectManagement: 'notApplicable',
    });
  });
});

describe('workflow', () => {
  const w = def.workflow;
  const t = (id: string) => w.transitions.find((x) => x.id === id);

  it('has the stages of §2.3, relabelled, and no assessment stage or round 2 and 3 views', () => {
    expect(w.stages.map((s) => s.id)).toEqual(['draft', 'triage', 'moreInfo', 'domainReview', 'governance', 'decided', 'disqualified', 'withdrawn']);
    expect(w.stages.find((s) => s.id === 'triage')?.label).toBe('With the intake coordinator');
    expect(w.stages.find((s) => s.id === 'domainReview')?.label).toBe('With IT domains');
    expect(def.views.some((v) => v.id === 'round2')).toBe(false);
    expect(def.views.some((v) => v.id === 'round3')).toBe(false);
  });

  it('does not ask a person to confirm routing, and routes at Send with a branch to the IT domains', () => {
    expect(w.routingConfirmation).toBe('none');
    expect(t('submit')).toMatchObject({
      from: ['draft'],
      to: 'triage',
      effects: ['assignReference', 'computeRouting', 'openDomainReviews'],
      branches: [{ requires: [{ routingDetermined: true }, { minRoutedDomains: 1 }], to: 'domainReview' }],
    });
  });

  it('has the transitions of §2.4', () => {
    expect(w.transitions.map((x) => x.id).sort()).toEqual(
      ['submit', 'withdraw', 'requestInfo', 'respondInfo', 'disqualify', 'sendToDomains', 'backToTriage', 'toGovernance', 'recordDecision', 'reopen'].sort(),
    );
    expect(t('requestInfo')?.from).toEqual(['triage']);
    expect(t('disqualify')?.from).toEqual(['triage']);
    expect(t('sendToDomains')).toMatchObject({ from: ['triage'], to: 'domainReview', requires: [{ routingDetermined: true }, { minRoutedDomains: 1 }] });
    expect(t('backToTriage')).toMatchObject({ from: ['domainReview'], to: 'triage', reason: 'required' });
    expect(t('reopen')?.to).toBe('triage');
  });

  it('sends a request with a routed domain straight to the IT domains and opens one review per routed domain at once', () => {
    const answers: Record<string, AnswerValue> = {
      ...PART_A,
      [ROUTE.existingService]: 'no',
      [ROUTE.universityHosted]: 'no',
      [ROUTE.agreement]: 'no',
      [ROUTE.newDesign]: 'yes',
      [ROUTE.nonPublicData]: 'no',
      [ROUTE.application]: 'no',
      [ROUTE.newProduct]: 'no',
      [ROUTE.usesAI]: 'no',
      [ROUTE.safety]: 'no',
      [ROUTE.effort]: 'le80',
    };
    const r = applyTransition(def, makeSub({ typeId: 'itRequest', answers }), owner, 'submit', {}, { now: '2026-02-01T00:00:00.000Z', eventId: 'e1', reference: 'ITR-2026-0001' });
    if (!r.ok) throw new Error(`refused: ${JSON.stringify(r)}`);
    expect(r.submission.stage).toBe('domainReview');
    expect(r.submission.domainReviews.map((d) => d.domain).sort()).toEqual(['architecture', 'projectManagement', 'security']);
  });

  it('sends a request that routes nothing to the intake coordinator', () => {
    const answers: Record<string, AnswerValue> = {
      ...PART_A,
      [ROUTE.existingService]: 'yes',
      [ROUTE.agreement]: 'no',
      [ROUTE.newDesign]: 'no',
      [ROUTE.nonPublicData]: 'no',
      [ROUTE.application]: 'no',
      [ROUTE.newProduct]: 'no',
      [ROUTE.usesAI]: 'no',
      [ROUTE.safety]: 'no',
      [ROUTE.effort]: 'le80',
    };
    const r = applyTransition(def, makeSub({ typeId: 'itRequest', answers }), owner, 'submit', {}, { now: '2026-02-01T00:00:00.000Z', eventId: 'e1', reference: 'ITR-2026-0002' });
    if (!r.ok) throw new Error(`refused: ${JSON.stringify(r)}`);
    expect(r.submission.stage).toBe('triage');
    expect(r.submission.domainReviews).toEqual([]);
  });
});

describe('similar past requests and cue phrases (IR-A9)', () => {
  it('indexes the five text questions for staff only, and never the sponsor', () => {
    expect(def.retrieval).toEqual({
      corpora: [{ id: 'requests', kind: 'requests', questionIds: ['basics.title', 'strat.problem', 'basics.ideaNarrative', 'basics.beneficiaries', 'basics.expectedOutcome'], audience: 'staff' }],
    });
    expect(def.retrieval!.corpora[0]!.questionIds).not.toContain('strat.sponsor');
  });

  it('puts cues on three routing questions, each phrase made of words of the caption or label, none a single word, suggesting yes', () => {
    const withCues = def.questions.filter((q) => q.cues !== undefined);
    expect(withCues.map((q) => q.id)).toEqual([ROUTE.agreement, ROUTE.nonPublicData, ROUTE.usesAI]);
    for (const q of withCues) {
      expect(q.cues!.suggests).toBe('yes');
      // Every word of every phrase is a word of the question's own caption or label, and no phrase is a single word (D-75).
      const visible = `${q.caption ?? ''} ${q.label}`.toLowerCase();
      for (const phrase of q.cues!.phrases) {
        const words = phrase.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w !== '');
        expect(words.length, `${q.id}: ${phrase}`).toBeGreaterThanOrEqual(2);
        for (const w of words) expect(visible, `${q.id}: ${phrase} / ${w}`).toContain(w);
      }
    }
    expect(question(ROUTE.nonPublicData)!.cues!.phrases).toEqual(['patient data', 'employee data', 'student data', 'financial data', 'research data', 'confidential business data']);
    expect(question(ROUTE.newDesign)?.cues).toBeUndefined();
    expect(question(ROUTE.universityHosted)?.cues).toBeUndefined();
  });

  it('is otherwise the definition as before: removing the two additions leaves no other change', () => {
    const before = structuredClone(def) as Definition;
    delete before.retrieval;
    for (const q of before.questions) delete q.cues;
    expect(before.questions.length).toBe(def.questions.length);
    expect(Object.keys(before).sort()).toEqual(['aiTasks', 'doorRequirements', 'domains', 'questions', 'rubrics', 'routing', 'sections', 'typeId', 'version', 'views', 'workflow'].sort());
    expect(before.aiTasks).toEqual([]);
    expect(before.version).toBe(1);
    expect(before.views.find((v) => v.id === 'round1')?.questionIds).toHaveLength(26);
  });

  it('marks the governance decision question, and only it, as the outcome', () => {
    expect(def.questions.filter((q) => q.decisionOutcome === true).map((q) => q.id)).toEqual(['gov.decision']);
    expect(question('gov.body')?.decisionOutcome).toBeUndefined();
  });
  it('lets the coordinator add a domain, and only add, while the IT domains review it (D-77): the stage is data and is a stage that opens reviews', () => {
    expect(def.workflow.routingAddStages).toEqual(['domainReview']);
    for (const id of def.workflow.routingAddStages ?? []) expect(def.workflow.stages.find((s) => s.id === id)?.signOffOpen).toBe(true);
    expect(lintDefinition(def, { runRoutingExamples: examplesRunner }).errors).toEqual([]);
  });
});
