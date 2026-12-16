import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { computeRouting } from './route.ts';
import { quiet, view } from './fixture.ts';
import type { RoutingDecision, RoutingInput } from './types.ts';

const dec = (routed: boolean, reason = 'because'): RoutingDecision => ({ routed, reason });
const run = (answers: RoutingInput['answers'], extra: Omit<RoutingInput, 'answers'> = {}) =>
  computeRouting(view, { answers, ...extra });
const get = (res: ReturnType<typeof run>, d: string) => res.results.find((r) => r.domain === d)!;
const withA = (patch: Record<string, boolean | number | undefined>) => ({ ...quiet(), ...patch }) as RoutingInput['answers'];

// domain -> [answers that route it, answers that do not, fact that, removed, makes it undetermined]
const CASES: [string, Record<string, boolean>, Record<string, boolean>, string][] = [
  ['security', { 'fact.existingServiceScope': false }, { 'fact.existingServiceScope': true }, 'fact.existingServiceScope'],
  ['compliance', { 'fact.existingServiceScope': false, 'fact.selfHosted': true }, { 'fact.selfHosted': false }, 'fact.selfHosted'],
  ['legal', { 'fact.existingServiceScope': false, 'fact.hasAgreement': true }, { 'fact.hasAgreement': false }, 'fact.hasAgreement'],
  ['architecture', { 'fact.existingSolution': false, 'fact.requiresDesign': true }, { 'fact.requiresDesign': false }, 'fact.requiresDesign'],
  ['data', { 'fact.newNonPublicDataAccess': true }, { 'fact.newNonPublicDataAccess': false }, 'fact.newNonPublicDataAccess'],
  ['applications', { 'fact.hasIntegration': true }, {}, 'fact.isApplication'],
  ['ai', { 'fact.usesAI': true }, { 'fact.usesAI': false }, 'fact.usesAI'],
];

describe('computed domains', () => {
  for (const [domain, yes, no, unansweredFact] of CASES) {
    it(`${domain}: routed, not routed and undetermined`, () => {
      expect(get(run(withA(yes)), domain).computed).toBe('routed');
      expect(get(run(withA(no)), domain).computed).toBe('notRouted');
      const a = withA({ 'fact.existingServiceScope': false, 'fact.existingSolution': false }) as Record<string, unknown>;
      delete a[unansweredFact];
      // for applications the other two are false, so the missing one decides; for the others it is required
      const r = get(run(a as RoutingInput['answers']), domain);
      expect(r.computed).toBe('undetermined');
      expect(r.final).toBeNull();
    });
  }

  it('compliance is not routed when existing scope is unknown but selfHosted is false', () => {
    const a = withA({ 'fact.selfHosted': false }) as Record<string, unknown>;
    delete a['fact.existingServiceScope'];
    expect(get(run(a as RoutingInput['answers']), 'compliance').computed).toBe('notRouted');
  });

  it('undetermined lists the unanswered question labels', () => {
    const a = withA({}) as Record<string, unknown>;
    delete a['fact.usesAI'];
    const r = get(run(a as RoutingInput['answers']), 'ai');
    expect(r.missingFacts).toEqual(['Is AI anticipated?']);
    expect(r.reason).toContain('Is AI anticipated?');
  });

  it('reasons cite question labels, routed and not routed', () => {
    const routed = get(run(withA({ 'fact.usesAI': true })), 'ai');
    expect(routed.reason).toContain('AI reviews AI use.');
    expect(routed.reason).toContain('"Is AI anticipated?" is Yes');
    const not = get(run(withA({})), 'security');
    expect(not.reason).toContain('"Is this an existing service scope?" is Yes');
  });
});

describe('Innovation (manual)', () => {
  it('awaits a decision, shows its four facts, and blocks routingDetermined', () => {
    const res = run(quiet());
    const inn = get(res, 'innovation');
    expect(inn.computed).toBe('awaitingDecision');
    expect(inn.final).toBeNull();
    expect(inn.factLabels).toEqual([
      'Is it a new product invention?',
      'Does it have health system value?',
      'Is it both external and internal?',
      'Does it have market introduction potential?',
    ]);
    expect(inn.notice).toContain('not yet confirmed');
    expect(res.routingDetermined).toBe(false);
    expect(res.pendingDomains).toEqual(['innovation']);
  });

  it('follows an explicit route decision, with its reason', () => {
    const res = run(quiet(), { manualDecisions: { innovation: dec(true, 'novel device') } });
    const inn = get(res, 'innovation');
    expect(inn.final).toBe(true);
    expect(inn.computed).toBe('awaitingDecision');
    expect(inn.finalReason).toContain('novel device');
    expect(res.routingDetermined).toBe(true);
  });

  it('follows an explicit do-not-route decision', () => {
    const res = run(quiet(), { manualDecisions: { innovation: dec(false) } });
    expect(get(res, 'innovation').final).toBe(false);
    expect(res.routingDetermined).toBe(true);
  });
});

describe('overrides', () => {
  it('replace the result but keep the computed result and reason', () => {
    const res = run(withA({ 'fact.usesAI': true }), { overrides: { ai: dec(false, 'out of scope') } });
    const ai = get(res, 'ai');
    expect(ai.final).toBe(false);
    expect(ai.computed).toBe('routed');
    expect(ai.reason).toContain('AI reviews AI use.');
    expect(ai.finalReason).toContain('out of scope');
    expect(ai.override?.reason).toBe('out of scope');
  });

  it('can force-route an undetermined domain', () => {
    const a = withA({}) as Record<string, unknown>;
    delete a['fact.usesAI'];
    const ai = get(run(a as RoutingInput['answers'], { overrides: { ai: dec(true) } }), 'ai');
    expect(ai.computed).toBe('undetermined');
    expect(ai.final).toBe(true);
  });
});

describe('Project Management (two passes)', () => {
  const decided = { manualDecisions: { innovation: dec(false) } };
  const two = { 'fact.usesAI': true, 'fact.newNonPublicDataAccess': true };
  const one = { 'fact.usesAI': true };

  it('81 hours alone routes', () => {
    const r = get(run(withA({ 'fact.estimatedHours': 81 }), decided), 'projectManagement');
    expect(r.final).toBe(true);
    expect(r.reason).toContain('"Estimated hours of work" is 81');
  });
  it('80 hours + 2 others routes', () => {
    const res = run(withA({ 'fact.estimatedHours': 80, ...two }), decided);
    expect(get(res, 'projectManagement').final).toBe(true);
    expect(res.facts['routing.otherDomainsRouted']).toBe(2);
  });
  it('80 hours + 1 other does not route', () => {
    const r = get(run(withA({ 'fact.estimatedHours': 80, ...one }), decided), 'projectManagement');
    expect(r.final).toBe(false);
  });
  it('Project Management never counts itself', () => {
    const res = run(withA({ 'fact.estimatedHours': 100 }), decided);
    expect(res.facts['routing.otherDomainsRouted']).toBe(0);
  });
  it('a manual Innovation decision tips the count', () => {
    const a = withA({ 'fact.estimatedHours': 80, ...one });
    expect(get(run(a, { manualDecisions: { innovation: dec(false) } }), 'projectManagement').final).toBe(false);
    expect(get(run(a, { manualDecisions: { innovation: dec(true) } }), 'projectManagement').final).toBe(true);
  });
  it('an override that removes a domain lowers the count', () => {
    const a = withA({ 'fact.estimatedHours': 80, ...two });
    const res = run(a, { ...decided, overrides: { ai: dec(false) } });
    expect(get(res, 'projectManagement').final).toBe(false);
    expect(res.facts['routing.otherDomainsRouted']).toBe(1);
  });
  it('an override that adds a domain raises the count', () => {
    const a = withA({ 'fact.estimatedHours': 80, ...one });
    const res = run(a, { ...decided, overrides: { data: dec(true) } });
    expect(get(res, 'projectManagement').final).toBe(true);
  });
  it('unknown hours with fewer than two others is undetermined', () => {
    const a = withA({ ...one }) as Record<string, unknown>;
    delete a['fact.estimatedHours'];
    const r = get(run(a as RoutingInput['answers'], decided), 'projectManagement');
    expect(r.computed).toBe('undetermined');
    expect(r.missingFacts).toContain('Estimated hours of work');
  });
  it('unknown hours with two others is still routed', () => {
    const a = withA({ ...two }) as Record<string, unknown>;
    delete a['fact.estimatedHours'];
    expect(get(run(a as RoutingInput['answers'], decided), 'projectManagement').final).toBe(true);
  });
  it('an undecided Innovation keeps the count unknown when it could tip it', () => {
    const a = withA({ 'fact.estimatedHours': 80, ...one });
    const r = get(run(a), 'projectManagement');
    expect(r.computed).toBe('undetermined');
    expect(r.missingFacts).toContain('Routing of Innovation');
  });
  it('an undecided Innovation does not matter when 2 are already routed', () => {
    const res = run(withA({ 'fact.estimatedHours': 80, ...two }));
    expect(get(res, 'projectManagement').final).toBe(true);
    expect(res.routingDetermined).toBe(false);
  });
  it('can itself be overridden', () => {
    const res = run(withA({ 'fact.estimatedHours': 81 }), { ...decided, overrides: { projectManagement: dec(false, 'handled elsewhere') } });
    const pm = get(res, 'projectManagement');
    expect(pm.final).toBe(false);
    expect(pm.computed).toBe('routed');
  });
});

describe('routingDetermined', () => {
  it('is true only when nothing is undetermined or awaiting', () => {
    expect(run(quiet(), { manualDecisions: { innovation: dec(false) } }).routingDetermined).toBe(true);
    expect(run(quiet()).routingDetermined).toBe(false);
    expect(run({}, { manualDecisions: { innovation: dec(false) } }).routingDetermined).toBe(false);
  });
});

describe('totality', () => {
  it('never throws for arbitrary answers, decisions and overrides', () => {
    const val = fc.oneof(fc.boolean(), fc.double({ noNaN: false }), fc.string(), fc.constant(undefined), fc.object() as fc.Arbitrary<never>);
    const keys = [...Object.keys(quiet()), 'junk', '__proto__', 'constructor'];
    const answers = fc.dictionary(fc.constantFrom(...keys), val);
    const decisions = fc.dictionary(fc.constantFrom('innovation', 'ai', 'projectManagement', '__proto__', 'nope'), fc.record({ routed: fc.boolean(), reason: fc.string() }));
    fc.assert(
      fc.property(answers, decisions, decisions, (a, m, o) => {
        const res = computeRouting(view, { answers: a as RoutingInput['answers'], manualDecisions: m, overrides: o });
        expect(res.results).toHaveLength(9);
      }),
      { numRuns: 300 },
    );
  });
});

describe('AI-added overrides (source: ai)', () => {
  const aiDec = (): RoutingDecision => ({
    routed: true,
    reason: 'Added automatically by AI.',
    by: 'AI assistant',
    at: '2026-01-01T00:00:00.000Z',
    source: 'ai',
    ai: {
      jobId: 'job-1',
      criterionId: 'crit-1',
      criterionText: 'text',
      evidence: [{ quote: 'a quote of four words', sourceQuestionId: 'q', sourceLabel: 'Q' }],
      inference: 'The request implies it.',
      confidence: 'strong',
    },
  });
  const a = () => withA({ 'fact.estimatedHours': 80, 'fact.existingServiceScope': true });

  it('finalReason names the domain and never says by hand', () => {
    const r = get(run(withA({ 'fact.usesAI': false }), { overrides: { ai: aiDec() } }), 'ai');
    expect(r.final).toBe(true);
    expect(r.finalReason).toBe(`Added automatically by AI (route to ${r.domainLabel}).`);
    expect(r.finalReason).not.toContain('by hand');
    expect(r.override?.source).toBe('ai');
    expect(r.override?.ai?.criterionId).toBe('crit-1');
  });
  it('without source the text is unchanged', () => {
    const r = get(run(withA({ 'fact.usesAI': false }), { overrides: { ai: dec(true, 'x') } }), 'ai');
    expect(r.finalReason).toBe(`Changed by hand by the intake coordinator (route to ${r.domainLabel}): x`);
  });
  it('an AI override counts toward Project Management like any override', () => {
    const decided = { manualDecisions: { innovation: dec(false) } };
    const count = (o: NonNullable<RoutingInput['overrides']>) => run(a(), { ...decided, overrides: o });
    const oneAi = count({ data: aiDec() });
    expect(oneAi.facts).toEqual(count({ data: dec(true) }).facts);
    expect(get(oneAi, 'projectManagement').final).toBe(false);
    const twoAi = count({ data: aiDec(), ai: aiDec() });
    expect(twoAi.facts).toEqual(count({ data: dec(true), ai: dec(true) }).facts);
    expect(get(twoAi, 'projectManagement').final).toBe(true);
    expect(get(twoAi, 'projectManagement').finalReason).not.toContain('Added automatically by AI');
  });
});
