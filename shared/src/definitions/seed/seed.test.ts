import { describe, expect, it } from 'vitest';
import { carriedValues, effectiveAnswers, isAnswered, viewComplete } from '../../engine/answers/index.ts';
import { explain, collectRefs } from '../../engine/condition/index.ts';
import { CLOSED_FIELD_TYPES, OPERATOR_FIELD_TYPES, domainRole } from '../registries.ts';
import type { AnswerValue, Condition, Definition, Question, Ref, Role } from '../types.ts';
import {
  DOMAIN_TYPE_DEFINITIONS,
  INNOVATION_DEFINITION as DEF,
  IT_REQUEST_AI_DEFINITION,
  IT_REQUEST_CHECKS_AI_DEFINITION,
  IT_REQUEST_DEFINITION,
  PUBLISH_ON_SEED,
  REQUEST_TYPE_CATALOG,
  ROUTING_FACT_IDS,
  STAGE_IDS,
  domainTypeDescription,
} from './index.ts';
import { SOURCE_QUESTIONS } from './sourceQuestions.fixture.ts';

const byId = new Map<string, Question>(DEF.questions.map((q) => [q.id, q]));
const order = new Map<string, number>(DEF.questions.map((q, i) => [q.id, i]));
const view = (id: string) => DEF.views.find((v) => v.id === id)!;
const COMPUTED = DEF.routing.rules.filter((r) => r.mode === 'computed');

describe('catalog', () => {
  it('lists one type per domain (nine); Innovation and every PUBLISH_ON_SEED type are published, with prefix INN', () => {
    expect(REQUEST_TYPE_CATALOG.map((t) => t.id)).toEqual([
      'innovation', 'security', 'compliance', 'legal', 'architecture', 'edw', 'applications', 'ai', 'projectManagement',
    ]);
    expect(REQUEST_TYPE_CATALOG.map((t) => t.id)).not.toContain('npp');
    expect(REQUEST_TYPE_CATALOG.map((t) => t.referencePrefix)).toEqual(['INN', 'SEC', 'CMP', 'LGL', 'ARC', 'EDW', 'APP', 'AI', 'PM']);
    expect(new Set(REQUEST_TYPE_CATALOG.map((t) => t.referencePrefix)).size).toBe(9);
    expect(REQUEST_TYPE_CATALOG.map((t) => t.order)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(REQUEST_TYPE_CATALOG.filter((t) => t.publishedVersion !== null).map((t) => t.id)).toEqual(['innovation', ...PUBLISH_ON_SEED]);
    for (const t of REQUEST_TYPE_CATALOG.slice(1)) {
      expect(t.publishedVersion).toBe(PUBLISH_ON_SEED.includes(t.id) ? 1 : null);
      expect(t.description).toBe(PUBLISH_ON_SEED.includes(t.id) ? domainTypeDescription(t.id) : 'Not available yet: the question set has not been supplied.');
    }
    expect(domainTypeDescription('legal')).toBe(
      'Assesses legal risks, contracts, privacy, and policy implications. Draft question set from the reference documents, for feedback.',
    );
    for (const t of REQUEST_TYPE_CATALOG) expect(t.referencePrefix).toMatch(/^[A-Z]{2,4}$/);
    expect(DEF.typeId).toBe('innovation');
    expect(DEF.version).toBe(1);
  });
});

describe('source questions', () => {
  it('has the 59 source questions', () => {
    expect(SOURCE_QUESTIONS).toHaveLength(59);
    expect(new Set(SOURCE_QUESTIONS.map((q) => q.id)).size).toBe(59);
  });

  it.each(SOURCE_QUESTIONS)('$id has the exact source wording and groups', ({ id, label, groups }) => {
    const q = byId.get(id);
    expect(q, `${id} missing`).toBeDefined();
    expect(q!.label).toBe(label);
    expect(q!.groups).toEqual(groups);
  });

  it('matches the group counts in the question bank (1 / 25 / 41, eight tagged both)', () => {
    const g = (n: number) => SOURCE_QUESTIONS.filter((q) => q.groups.includes(n)).length;
    expect([g(1), g(2), g(3)]).toEqual([1, 25, 41]);
    expect(SOURCE_QUESTIONS.filter((q) => q.groups.length === 2)).toHaveLength(8);
  });

  it('only the bank-proposed types and options are used', () => {
    const t = (id: string) => byId.get(id)!.type;
    expect(t('strat.sponsor')).toBe('approvedSponsor');
    expect(t('fin.capex')).toBe('money');
    expect(t('fin.opex')).toBe('money');
    expect(t('risk.aiReliance')).toBe('yesNoDescribe');
    expect(t('sec.phi')).toBe('yesNoDescribe');
    expect(byId.get('strat.category')!.options!.map((o) => o.label)).toEqual([
      'Incremental improvement',
      'Transformational / disruptive',
      'Commercialization opportunity',
      'Modernization',
      'New vendor solution',
    ]);
    expect(byId.get('strat.areas')!.options!.map((o) => o.label)).toEqual(['IT', 'Clinical', 'Operations', 'Other']);
    expect(byId.get('strat.areas')!.options!.find((o) => o.id === 'other')!.allowsOtherText).toBe(true);
  });

  it('shows sec.aiExplainability only when risk.aiReliance is yes', () => {
    const q = byId.get('sec.aiExplainability')!;
    expect(q.visibleWhen).toMatchObject({ isTrue: { answer: 'risk.aiReliance' } });
    expect(order.get('risk.aiReliance')!).toBeLessThan(order.get('sec.aiExplainability')!);
    const on = explain(q.visibleWhen!, { answers: { 'risk.aiReliance': { value: true } } });
    const off = explain(q.visibleWhen!, { answers: { 'risk.aiReliance': { value: false } } });
    expect([on.result, off.result]).toEqual([true, false]);
  });
});

describe('round 1 and layouts (D-1, D-22, D-31)', () => {
  it('round 1 is exactly the agreed questions, in order', () => {
    expect(view('round1').questionIds).toEqual([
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
    ]);
    expect(byId.get('strat.problem')!.groups).toEqual([2]);
    expect(byId.get('basics.ideaNarrative')!.required).toBeUndefined();
    for (const id of view('round1').questionIds.filter((i) => i !== 'basics.ideaNarrative')) {
      expect(byId.get(id)!.required, id).toBe(true);
    }
    expect(byId.get('basics.usesAI')!.type).toBe('yesNo');
    expect(byId.get('basics.involvesPHI')!.type).toBe('yesNo');
    expect(byId.get('basics.usesAI')!.pageGroup).toBe(byId.get('basics.involvesPHI')!.pageGroup);
  });

  it('no label writes "(optional)" itself: the form adds that tag to a question that is not required', () => {
    expect(byId.get('basics.ideaNarrative')!.label).toBe('Describe your idea in your own words.');
    for (const q of DEF.questions) expect(q.label, q.id).not.toMatch(/\(optional\)/i);
  });

  it('has the two follow-up questions of D-54, each directly after its parent, on the same page', () => {
    const ids = view('round1').questionIds;
    for (const [child, parent] of [['basics.aiPurpose', 'basics.usesAI'], ['basics.phiDetail', 'basics.involvesPHI']] as const) {
      const q = byId.get(child)!;
      expect(ids.indexOf(child), child).toBe(ids.indexOf(parent) + 1);
      expect(order.get(child)!, child).toBeGreaterThan(order.get(parent)!);
      expect(q.type).toBe('longText');
      expect(q.required).toBe(true);
      expect(q.pageGroup).toBe(byId.get(parent)!.pageGroup);
      expect(q.sectionId).toBe(byId.get(parent)!.sectionId);
      expect(q.visibleWhen).toMatchObject({ isTrue: { answer: parent } });
      expect(q.help, child).toMatch(/^Why we ask: .+Example: /);
    }
    expect(byId.get('basics.aiPurpose')!.label).toBe('What would the AI do in this idea?');
    expect(byId.get('basics.phiDetail')!.label).toBe('What patient information would it use, and who would see it?');
    expect(byId.get('basics.phiDetail')!.caption).toBe('Describe the kinds of information only. Do not enter actual patient details.');
    expect(byId.get('basics.aiPurpose')!.caption).toBeUndefined();
  });

  it('carries the approved help text on the idea box, Problem and Sponsor (Q4, Q5)', () => {
    expect(byId.get('basics.ideaNarrative')!.help).toBe(
      "Why we ask: if you write it here, the assistant can suggest answers to the other questions for you to check. Do not include patient details. Example: I want a small robot in each inpatient room that hands out the day's medications. It reads the active medication orders from Epic, reminds the patient when a dose is due, confirms it was taken and tells the nurse if a dose is missed. Today nurses spend much of each shift on medication rounds and doses run late. It would help patients, nurses and pharmacy. It needs AI to recognise pills and doses. It would use kinds of patient information such as the medication list, seen only by the care team. Maria Gomez would be the sponsor.",
    );
    expect(byId.get('strat.problem')!.help).toBe(
      'Why we ask: reviewers start from the problem, not the solution. Example: \u201cNurses spend much of each shift on routine medication rounds, and doses run late when the unit is busy.\u201d',
    );
    expect(byId.get('strat.sponsor')!.help).toBe(
      'Why we ask: the intake team needs a named person who is responsible for the idea and can speak for it. Example: the director of your unit. Choose them from the list of approved sponsors. If they are not on it, contact the intake team to have them added.',
    );
  });

  it('round 2 is group 2 plus the 15 facts; round 3 is group 3', () => {
    const g2 = SOURCE_QUESTIONS.filter((q) => q.groups.includes(2)).map((q) => q.id);
    const g3 = SOURCE_QUESTIONS.filter((q) => q.groups.includes(3)).map((q) => q.id);
    expect(view('round2').questionIds).toEqual([...g2, ...ROUTING_FACT_IDS]);
    expect(view('round3').questionIds).toEqual(g3);
    const both = SOURCE_QUESTIONS.filter((q) => q.groups.length === 2).map((q) => q.id);
    for (const id of both) {
      expect(view('round2').questionIds).toContain(id);
      expect(view('round3').questionIds).toContain(id);
    }
  });

  it('every one of the 59 questions is in some view', () => {
    const inViews = new Set(DEF.views.flatMap((v) => v.questionIds));
    for (const q of SOURCE_QUESTIONS) expect(inViews.has(q.id), q.id).toBe(true);
    for (const q of DEF.questions) expect(inViews.has(q.id), q.id).toBe(true);
  });

  it('submitter views are paged, staff views are sectioned (D-22, ADR-12)', () => {
    expect(view('round1').layout).toEqual({ kind: 'paged', chunkBy: 'pageGroup', outline: 'stepLabel', aiEntry: 'freeText' });
    expect(view('infoResponse').layout).toMatchObject({ kind: 'paged', chunkBy: 'pageGroup', aiEntry: 'none' });
    for (const id of ['round2', 'round3', 'governanceDecision']) {
      expect(view(id).layout).toMatchObject({
        kind: 'sectioned',
        chunkSize: 5,
        outline: 'side',
        context: ['earlierAnswers', 'routing'],
        density: 'compact',
      });
    }
  });
});

describe('routing facts and carry-forward', () => {
  it('has 15 facts in round 2: 14 yes/no and estimated hours as a number', () => {
    expect(ROUTING_FACT_IDS).toHaveLength(15);
    const facts = ROUTING_FACT_IDS.map((id) => byId.get(id)!);
    expect(facts.every((q) => q.sectionId === 'routingFacts')).toBe(true);
    expect(facts.filter((q) => q.type === 'yesNo')).toHaveLength(14);
    const hours = byId.get('fact.estimatedHours')!;
    expect(hours.type).toBe('number');
    expect(hours.constraints).toEqual({ min: 0, unit: 'hours' });
    expect(DEF.questions.filter((q) => q.id.startsWith('fact.')).map((q) => q.id)).toEqual([...ROUTING_FACT_IDS]);
  });

  it('carries the round 1 answers forward exactly as agreed (D-13, D-32)', () => {
    const cf = (id: string) => byId.get(id)!.carryForward;
    expect(cf('fact.usesAI')).toEqual({ from: 'basics.usesAI', map: 'identity' });
    // D-54: yes/no from the parent and the description from the follow-up.
    expect(cf('risk.aiReliance')).toEqual({ from: 'basics.usesAI', map: 'toYesNoDescribe', describeFrom: 'basics.aiPurpose' });
    expect(cf('sec.phi')).toEqual({ from: 'basics.involvesPHI', map: 'toYesNoDescribe', describeFrom: 'basics.phiDetail' });
    // PHI = Yes pre-fills the data-access fact as Yes; PHI = No maps to nothing.
    expect(cf('fact.newNonPublicDataAccess')).toEqual({ from: 'basics.involvesPHI', map: [{ when: true, value: true }] });
    const all = DEF.questions.filter((q) => q.carryForward !== undefined).map((q) => q.id);
    expect(all.sort()).toEqual(['fact.newNonPublicDataAccess', 'fact.usesAI', 'risk.aiReliance', 'sec.phi']);
  });
});

describe('round 1 follow-up questions in the engine (D-54)', () => {
  const base: Record<string, AnswerValue> = {
    'basics.title': 'Synthetic idea',
    'strat.problem': 'A synthetic problem.',
    'basics.description': 'A synthetic description.',
    'basics.beneficiaries': 'Synthetic people.',
    'strat.sponsor': { sponsorId: 'sample-sponsor-morgan-ellis', displayName: 'Morgan Ellis', mail: 'morgan.ellis@example.org', title: 'Chief Nursing Officer', department: 'Nursing Administration' },
    'basics.usesAI': false,
    'basics.involvesPHI': false,
  };
  const missing = (answers: Record<string, AnswerValue>): string[] => viewComplete(DEF, 'round1', answers).missing.map((m) => m.questionId);

  it('both answers No: the follow-ups are hidden and the view is complete without them', () => {
    expect(viewComplete(DEF, 'round1', base)).toEqual({ complete: true, missing: [] });
    const shown = effectiveAnswers(DEF, base);
    expect(shown).not.toHaveProperty('basics.aiPurpose');
    expect(shown).not.toHaveProperty('basics.phiDetail');
  });

  it('answering Yes shows the follow-up and requires it (blank does not count)', () => {
    expect(missing({ ...base, 'basics.usesAI': true })).toEqual(['basics.aiPurpose']);
    expect(missing({ ...base, 'basics.usesAI': true, 'basics.aiPurpose': '   ' })).toEqual(['basics.aiPurpose']);
    expect(missing({ ...base, 'basics.involvesPHI': true })).toEqual(['basics.phiDetail']);
    expect(missing({ ...base, 'basics.usesAI': true, 'basics.involvesPHI': true })).toEqual(['basics.aiPurpose', 'basics.phiDetail']);
    const done = { ...base, 'basics.usesAI': true, 'basics.aiPurpose': 'It would sort messages.', 'basics.involvesPHI': true, 'basics.phiDetail': 'Appointment times; nurses only.' };
    expect(viewComplete(DEF, 'round1', done).complete).toBe(true);
    expect(effectiveAnswers(DEF, done)['basics.aiPurpose']).toBe('It would sort messages.');
  });

  it('Yes then No with a stored value: the value is kept, not counted as an answer, and never blocks sending', () => {
    const flipped = { ...base, 'basics.usesAI': false, 'basics.aiPurpose': 'Typed while it was Yes.', 'basics.involvesPHI': false, 'basics.phiDetail': 'Typed while it was Yes.' };
    expect(viewComplete(DEF, 'round1', flipped)).toEqual({ complete: true, missing: [] });
    expect(effectiveAnswers(DEF, flipped)).not.toHaveProperty('basics.aiPurpose');
    expect(isAnswered(effectiveAnswers(DEF, flipped)['basics.aiPurpose'])).toBe(false);
    // Flipping back restores it (HCI: hidden answers are retained and restored).
    expect(effectiveAnswers(DEF, { ...flipped, 'basics.usesAI': true })['basics.aiPurpose']).toBe('Typed while it was Yes.');
    // A stored value that would be invalid while shown does not block either.
    expect(viewComplete(DEF, 'round1', { ...base, 'basics.aiPurpose': 'x'.repeat(30000) }).complete).toBe(true);
  });

  it('carries yes and the follow-up text into the analyst questions (risk.aiReliance, sec.phi)', () => {
    const answers = { ...base, 'basics.usesAI': true, 'basics.aiPurpose': 'It would sort messages.', 'basics.involvesPHI': true, 'basics.phiDetail': 'Appointment times; nurses only.' };
    const carried = carriedValues(DEF, answers);
    expect(carried.find((c) => c.targetId === 'risk.aiReliance')?.suggested).toEqual({ value: true, describe: 'It would sort messages.' });
    expect(carried.find((c) => c.targetId === 'sec.phi')?.suggested).toEqual({ value: true, describe: 'Appointment times; nurses only.' });
    // While a follow-up is still empty only yes carries, and the carried yes is not an answer.
    const early = carriedValues(DEF, { ...base, 'basics.usesAI': true }).find((c) => c.targetId === 'risk.aiReliance');
    expect(early).toMatchObject({ status: 'suggested', suggested: { value: true } });
    expect(early?.suggested).not.toHaveProperty('describe');
  });
});

describe('routing definition', () => {
  it('has nine domains and exactly one rule per domain', () => {
    expect(DEF.domains.map((d) => d.id)).toEqual([
      'security',
      'compliance',
      'legal',
      'architecture',
      'data',
      'applications',
      'innovation',
      'ai',
      'projectManagement',
    ]);
    expect(DEF.routing.rules.map((r) => r.domain).sort()).toEqual(DEF.domains.map((d) => d.id).sort());
  });

  it('Innovation is manual, with its four facts and no computed rule (D-14, O-1)', () => {
    const rule = DEF.routing.rules.find((r) => r.domain === 'innovation')!;
    expect(rule.mode).toBe('manual');
    if (rule.mode !== 'manual') throw new Error('unreachable');
    expect(rule.factIds).toEqual([
      'fact.newProductInvention',
      'fact.healthSystemValue',
      'fact.externalAndInternal',
      'fact.marketPotential',
    ]);
    expect(rule.notice).toContain('not yet confirmed');
    expect(COMPUTED.map((r) => r.domain)).not.toContain('innovation');
  });

  it('Project Management is the only pass-2 rule and reads the derived count', () => {
    expect(COMPUTED.filter((r) => r.pass === 2).map((r) => r.domain)).toEqual(['projectManagement']);
    expect(DEF.routing.derivedFacts).toEqual([{ id: 'routing.otherDomainsRouted', kind: 'countRoutedDomains', pass: 1 }]);
    for (const r of COMPUTED.filter((x) => x.pass === 1)) {
      expect(collectRefs(r.when).some((ref) => 'fact' in ref), r.domain).toBe(false);
    }
  });

  it('computed rules read only closed question types', () => {
    for (const r of COMPUTED) {
      for (const ref of collectRefs(r.when)) {
        if ('answer' in ref) expect(CLOSED_FIELD_TYPES as readonly string[], r.domain).toContain(byId.get(ref.answer)!.type);
      }
    }
  });

  it('examples are well formed and cover routed and not routed per computed domain', () => {
    const domainIds = new Set(DEF.domains.map((d) => d.id));
    const manual = new Set(DEF.routing.rules.filter((r) => r.mode === 'manual').map((r) => r.domain));
    const exampleIds = DEF.routing.examples.map((e) => e.id);
    expect(new Set(exampleIds).size).toBe(exampleIds.length);
    for (const e of DEF.routing.examples) {
      for (const k of Object.keys(e.answers)) expect(byId.has(k), `${e.id}: ${k}`).toBe(true);
      for (const d of e.expectRouted) expect(domainIds.has(d), `${e.id}: ${d}`).toBe(true);
      for (const d of e.expectUndetermined ?? []) expect(domainIds.has(d), `${e.id}: ${d}`).toBe(true);
      for (const d of Object.keys(e.manualDecisions ?? {})) expect(manual.has(d), `${e.id} manual ${d}`).toBe(true);
      for (const d of Object.keys(e.overrides ?? {})) expect(manual.has(d), `${e.id} override ${d}`).toBe(false);
    }
    for (const r of COMPUTED) {
      const routed = DEF.routing.examples.filter((e) => e.expectRouted.includes(r.domain));
      const notRouted = DEF.routing.examples.filter((e) => !e.expectRouted.includes(r.domain));
      expect(routed.length, `${r.domain} routed`).toBeGreaterThan(0);
      expect(notRouted.length, `${r.domain} not routed`).toBeGreaterThan(0);
    }
    expect(DEF.routing.examples.some((e) => e.manualDecisions?.['innovation'] === true)).toBe(true);
    for (const id of ['pm-81-hours', 'pm-80-hours-two-others', 'pm-80-hours-one-other', 'pm-innovation-tips-count', 'pm-override-removes-domain']) {
      expect(exampleIds, id).toContain(id);
    }
  });

  it('pass-1 computed examples agree with the rules, checked with the condition engine', () => {
    // Independent check of every pass-1 expectation (Project Management needs the router, T05).
    for (const e of DEF.routing.examples) {
      if (e.overrides) continue;
      for (const r of COMPUTED.filter((x) => x.pass === 1)) {
        const { result } = explain(r.when, { answers: e.answers });
        const expected = e.expectUndetermined?.includes(r.domain) ? 'unknown' : e.expectRouted.includes(r.domain);
        expect(result, `${e.id} / ${r.domain}`).toBe(expected);
      }
    }
  });
});

describe('Project Management examples (pass 2)', () => {
  it('each example agrees with the rule when the other-domain count is taken from its expected result', () => {
    const pm = COMPUTED.find((r) => r.domain === 'projectManagement')!;
    for (const e of DEF.routing.examples) {
      if (e.overrides?.['projectManagement'] !== undefined) continue;
      const others = e.expectRouted.filter((d) => d !== 'projectManagement').length;
      const { result } = explain(pm.when, { answers: e.answers, facts: { 'routing.otherDomainsRouted': others } });
      expect(result, e.id).toBe(e.expectRouted.includes('projectManagement'));
    }
  });
});

describe('workflow', () => {
  const { stages, transitions } = DEF.workflow;
  const stageIds = new Set(stages.map((s) => s.id));
  const roles = new Set<Role>(['submitter', 'ba', 'admin', ...DEF.domains.map((d) => domainRole(d.id))]);

  it('has the agreed stages and transitions', () => {
    expect(stages.map((s) => s.id)).toEqual(Object.values(STAGE_IDS));
    expect(DEF.workflow.initial).toBe('draft');
    expect(stages.filter((s) => s.kind === 'draft').map((s) => s.id)).toEqual(['draft']);
    expect(stages.filter((s) => s.kind === 'terminal').map((s) => s.id)).toEqual(['decided', 'disqualified', 'withdrawn']);
    expect(stages.filter((s) => s.signOffOpen).map((s) => s.id)).toEqual(['domainReview', 'governance']);
    expect(transitions.map((t) => t.id)).toEqual([
      'submit',
      'withdraw',
      'requestInfo',
      'respondInfo',
      'startAssessment',
      'backToTriage',
      'disqualify',
      'sendToDomains',
      'backToAssessment',
      'toGovernance',
      'recordDecision',
      'reopen',
    ]);
  });

  it('undoable only for requestInfo, startAssessment and disqualify (D-26); every reason visible (D-48)', () => {
    expect(transitions.filter((t) => t.undoable).map((t) => t.id)).toEqual(['requestInfo', 'startAssessment', 'disqualify']);
    expect(transitions.every((t) => t.reasonVisibleToSubmitter)).toBe(true);
    const reason = Object.fromEntries(transitions.map((t) => [t.id, t.reason]));
    expect(reason).toMatchObject({
      submit: 'none',
      withdraw: 'optional',
      requestInfo: 'required',
      disqualify: 'required',
      backToTriage: 'required',
      backToAssessment: 'required',
      reopen: 'required',
      sendToDomains: 'none',
      recordDecision: 'none',
    });
  });

  it('sendToDomains opens domain reviews and needs routing; submit assigns the reference', () => {
    const t = (id: string) => transitions.find((x) => x.id === id)!;
    expect(t('sendToDomains').effects).toEqual(['computeRouting', 'openDomainReviews']);
    expect(t('sendToDomains').requires).toEqual([{ viewComplete: 'round3' }, { routingDetermined: true }, { minRoutedDomains: 1 }]);
    expect(t('submit').effects).toEqual(['assignReference']);
    expect(t('startAssessment').effects).toEqual(['computeRouting']);
    expect(t('respondInfo').to).toEqual({ previous: true });
    expect(t('recordDecision').effects).toEqual(['closeDomainReviews']);
  });

  it('references resolve: stages, views, roles', () => {
    for (const t of transitions) {
      for (const f of t.from) expect(stageIds.has(f), `${t.id} from ${f}`).toBe(true);
      if (typeof t.to === 'string') expect(stageIds.has(t.to), `${t.id} to`).toBe(true);
      for (const r of t.roles) expect(roles.has(r), `${t.id} role ${r}`).toBe(true);
      for (const req of t.requires) if ('viewComplete' in req) expect(view(req.viewComplete), t.id).toBeDefined();
    }
    for (const s of stages) {
      for (const e of s.editable) {
        expect(view(e.viewId), s.id).toBeDefined();
        for (const r of e.roles) expect(roles.has(r)).toBe(true);
      }
    }
  });

  it('every stage is reachable and every non-terminal stage can reach a terminal one', () => {
    const next = (s: string) =>
      transitions.filter((t) => t.from.includes(s)).flatMap((t) => (typeof t.to === 'string' ? [t.to] : stages.map((x) => x.id)));
    const reach = new Set<string>(['draft']);
    for (const s of reach) for (const n of next(s)) reach.add(n);
    expect([...reach].sort()).toEqual([...stageIds].sort());
    for (const s of stages.filter((x) => x.kind !== 'terminal')) {
      const seen = new Set<string>([s.id]);
      for (const c of seen) for (const n of next(c)) seen.add(n);
      expect(stages.some((x) => x.kind === 'terminal' && seen.has(x.id)), s.id).toBe(true);
    }
  });
});

describe('governance decision (D-4, D-34, D-90)', () => {
  const DECISION_OPTIONS = [
    { id: 'approved', label: 'Approved' },
    { id: 'declined', label: 'Declined' },
    { id: 'deferred', label: 'Deferred' },
    { id: 'furtherInvestigation', label: 'Needs further investigation' },
  ];
  const DECISION_CAPTION =
    'Deferred means it will be looked at later, or kept in the backlog. Needs further investigation means the governance body wants more facts before it decides.';
  // Every definition the seed publishes or composes: the innovation type, the IT request type (and its AI variants) and every domain type.
  const SEEDED: [string, Definition][] = [
    ['innovation', DEF],
    ['itRequest', IT_REQUEST_DEFINITION],
    ['itRequest (AI)', IT_REQUEST_AI_DEFINITION],
    ['itRequest (checks AI)', IT_REQUEST_CHECKS_AI_DEFINITION],
    ...DOMAIN_TYPE_DEFINITIONS.map((d): [string, Definition] => [d.typeId, d]),
  ];

  it('offers the five bodies', () => {
    expect(byId.get('gov.body')!.options!.map((o) => o.label)).toEqual(['DEC', 'EAC', 'TISG', 'AAC', 'DG']);
  });

  it.each(SEEDED)('%s: the decision has exactly the four outcomes, in order, with the help line, and there is no conditions question', (_name, d) => {
    const decision = d.questions.find((q) => q.id === 'gov.decision')!;
    expect(decision.type).toBe('singleChoice');
    expect(decision.options).toEqual(DECISION_OPTIONS);
    expect(decision.caption).toBe(DECISION_CAPTION);
    expect(decision.required).toBe(true);
    expect(d.questions.some((q) => q.id === 'gov.conditions')).toBe(false);
    expect(d.views.find((v) => v.id === 'governanceDecision')!.questionIds).toEqual(['gov.body', 'gov.decision', 'gov.date']);
  });

  it('the IT request type marks the decision as the outcome of a decided request, and innovation does not', () => {
    expect(IT_REQUEST_DEFINITION.questions.find((q) => q.id === 'gov.decision')!.decisionOutcome).toBe(true);
    expect(DEF.questions.find((q) => q.id === 'gov.decision')!.decisionOutcome).toBeUndefined();
  });

  it('a decision is complete with a body, any one of the four outcomes and a date, and needs nothing else', () => {
    for (const o of DECISION_OPTIONS) {
      const answers = { 'gov.body': 'dec', 'gov.decision': o.id, 'gov.date': '2026-03-31' };
      expect(viewComplete(DEF, 'governanceDecision', answers), o.id).toEqual({ complete: true, missing: [] });
    }
  });
});

describe('rubric and AI tasks (D-5, O-3)', () => {
  it('has one SAMPLE rubric whose weights sum to 1', () => {
    expect(DEF.rubrics).toHaveLength(1);
    const r = DEF.rubrics[0]!;
    expect(r.status).toBe('sample');
    expect(r.criteria.reduce((s, c) => s + c.weight, 0)).toBe(1);
    for (const c of r.criteria) {
      expect(c.guidance.startsWith('SAMPLE')).toBe(true);
      for (const id of c.evidenceQuestionIds) expect(byId.has(id), id).toBe(true);
    }
  });

  it('configures all five AI task kinds, followUps capped at 5', () => {
    expect(DEF.aiTasks.map((t) => t.kind)).toEqual(['prefill', 'routingFacts', 'domainScore', 'committeeSummary', 'followUps']);
    expect(DEF.aiTasks.find((t) => t.kind === 'followUps')!.maxItems).toBe(5);
    expect(DEF.aiTasks.find((t) => t.kind === 'domainScore')!.rubricId).toBe(DEF.rubrics[0]!.id);
  });
});

describe('referential integrity', () => {
  const sectionIds = new Set(DEF.sections.map((s) => s.id));
  const viewIds = new Set(DEF.views.map((v) => v.id));
  const stageIds = new Set(DEF.workflow.stages.map((s) => s.id));
  const factIds = new Set(DEF.routing.derivedFacts.map((f) => f.id));

  const conditions: { where: string; cond: Condition; q?: Question }[] = [];
  for (const q of DEF.questions) {
    if (q.visibleWhen) conditions.push({ where: `${q.id}.visibleWhen`, cond: q.visibleWhen, q });
    if (typeof q.required === 'object') conditions.push({ where: `${q.id}.required`, cond: q.required, q });
  }
  for (const r of COMPUTED) conditions.push({ where: `routing.${r.domain}`, cond: r.when });
  for (const t of DEF.workflow.transitions) {
    for (const req of t.requires) if ('condition' in req) conditions.push({ where: `transition.${t.id}`, cond: req.condition });
  }

  it('questions are unique, in known sections, with options iff choice', () => {
    expect(new Set(DEF.questions.map((q) => q.id)).size).toBe(DEF.questions.length);
    expect(DEF.questions.some((q) => q.id.startsWith('fu.'))).toBe(false);
    for (const q of DEF.questions) {
      expect(sectionIds.has(q.sectionId), q.id).toBe(true);
      expect(q.options !== undefined, q.id).toBe(q.type === 'singleChoice' || q.type === 'multiChoice');
      expect(new Set(q.options?.map((o) => o.id)).size, q.id).toBe(q.options?.length ?? 0);
    }
  });

  it('views, stages, tasks and rubric evidence point at things that exist', () => {
    for (const v of DEF.views) {
      for (const id of v.questionIds) expect(byId.has(id), `${v.id}: ${id}`).toBe(true);
      for (const id of v.contextViewIds ?? []) expect(viewIds.has(id), `${v.id}: ${id}`).toBe(true);
    }
    for (const t of DEF.aiTasks) {
      for (const id of t.sourceViewIds) expect(viewIds.has(id), t.kind).toBe(true);
      if (t.targetViewId) expect(viewIds.has(t.targetViewId), t.kind).toBe(true);
      for (const s of t.stages) expect(stageIds.has(s), `${t.kind}: ${s}`).toBe(true);
    }
    for (const r of DEF.routing.rules) if (r.mode === 'manual') for (const id of r.factIds) expect(byId.has(id), id).toBe(true);
  });

  it('carry-forward sources exist, come earlier, and have compatible types', () => {
    for (const q of DEF.questions.filter((x) => x.carryForward)) {
      const from = byId.get(q.carryForward!.from)!;
      expect(from, q.id).toBeDefined();
      expect(order.get(from.id)!, q.id).toBeLessThan(order.get(q.id)!);
      if (q.carryForward!.map === 'identity') expect(from.type).toBe(q.type);
      if (q.carryForward!.map === 'toYesNoDescribe') {
        expect(from.type).toBe('yesNo');
        expect(q.type).toBe('yesNoDescribe');
      }
      if (q.carryForward!.describeFrom !== undefined) {
        const text = byId.get(q.carryForward!.describeFrom)!;
        expect(['shortText', 'longText'], q.id).toContain(text.type);
        expect(order.get(text.id)!, q.id).toBeLessThan(order.get(q.id)!);
      }
    }
  });

  it.each(conditions)('$where: refs resolve, are earlier, type-check, and evaluate with no invalid leaf', ({ cond, q }) => {
    const checkRef = (ref: Ref) => {
      if ('fact' in ref) return expect(factIds.has(ref.fact), ref.fact).toBe(true);
      const target = byId.get(ref.answer);
      expect(target, ref.answer).toBeDefined();
      if (q) expect(order.get(ref.answer)!).toBeLessThan(order.get(q.id)!);
    };
    collectRefs(cond).forEach(checkRef);

    const sample: Record<string, AnswerValue> = {};
    for (const x of DEF.questions) {
      sample[x.id] = { yesNo: true, number: 90, singleChoice: x.options?.[0]?.id ?? '', yesNoDescribe: { value: true } }[
        x.type as 'yesNo' | 'number' | 'singleChoice' | 'yesNoDescribe'
      ] ?? 'text';
    }
    for (const answers of [{}, sample]) {
      const { leaves } = explain(cond, { answers, facts: { 'routing.otherDomainsRouted': 2 } });
      expect(leaves.some((l) => l.op === 'invalid')).toBe(false);
    }
    // operator and answer-type compatibility (ARCH "Static type checks")
    const ops: (keyof typeof OPERATOR_FIELD_TYPES)[] = ['eq', 'in', 'includes', 'gt', 'gte', 'lt', 'lte', 'answered', 'isTrue'];
    const visit = (c: Condition): void => {
      const n = c as Record<string, unknown>;
      for (const key of ['all', 'any']) for (const child of (n[key] as Condition[] | undefined) ?? []) visit(child);
      if (n['not']) visit(n['not'] as Condition);
      for (const op of ops) {
        const arg = n[op];
        if (arg === undefined) continue;
        const ref = (Array.isArray(arg) ? arg[0] : arg) as Ref;
        if ('answer' in ref) expect(OPERATOR_FIELD_TYPES[op] as readonly string[], `${op} on ${ref.answer}`).toContain(byId.get(ref.answer)!.type);
        if (op === 'eq' && 'answer' in ref && byId.get(ref.answer)!.options) {
          expect(byId.get(ref.answer)!.options!.map((o) => o.id)).toContain((arg as [Ref, string])[1]);
        }
      }
    };
    visit(cond);
  });
});

describe('serialization', () => {
  it('survives a JSON round trip unchanged', () => {
    expect(JSON.parse(JSON.stringify(DEF))).toEqual(DEF);
    expect(JSON.parse(JSON.stringify(REQUEST_TYPE_CATALOG))).toEqual(REQUEST_TYPE_CATALOG);
  });

  it('contains only plain data', () => {
    const walk = (v: unknown, path: string): void => {
      expect(typeof v, path).not.toBe('function');
      expect(v, path).not.toBeUndefined();
      if (v !== null && typeof v === 'object') {
        expect([Object.prototype, Array.prototype, null], path).toContain(Object.getPrototypeOf(v));
        for (const [k, c] of Object.entries(v)) walk(c, `${path}.${k}`);
      }
    };
    walk(DEF, 'definition');
    walk(REQUEST_TYPE_CATALOG, 'catalog');
  });
});
