import { describe, expect, it } from 'vitest';
import type { ComputedDomainRouting, DomainCriterion, RoutingDefinition } from '../../definitions/types.ts';
import {
  candidateCriteria,
  candidateDomains,
  criterionCues,
  establishedByAnswers,
  establishedByEvidence,
  hasOwnEvidence,
  evidenceConfidence,
  needsAiCall,
  planAdds,
  resolvePrerequisites,
  routingAddsInputHash,
  type ProposedAdd,
  type RoutingAddsHashInput,
} from './index.ts';

const when = { const: true } as const;
const computed = (domain: string, pass: 1 | 2 = 1): ComputedDomainRouting => ({
  domain, mode: 'computed', pass, when, reason: 'r', reasonNotRouted: 'n', source: 's',
});
const crit = (id: string, domains: string[], extra: Partial<DomainCriterion> = {}): DomainCriterion => ({
  id, domains, text: `text ${id}`, questionIds: [], ...extra,
});
const routing = (criteria?: DomainCriterion[]): RoutingDefinition => ({
  rules: [
    computed('a'),
    computed('b'),
    computed('c'),
    computed('nocrit'),
    computed('pm', 2),
    { domain: 'man', mode: 'manual', pass: 1, factIds: [], notice: '', source: '' },
  ],
  derivedFacts: [],
  examples: [],
  ...(criteria ? { criteria } : {}),
});
const criteria = [crit('c.a', ['a']), crit('c.bc', ['b', 'c']), crit('c.pm', ['pm']), crit('c.man', ['man'])];

describe('candidateDomains', () => {
  it('lists pass-1 computed domains with a criterion that are not routed or blocked', () => {
    expect(candidateDomains(routing(criteria), { routed: [], blocked: [] })).toEqual(['a', 'b', 'c']);
  });
  it('excludes routed and blocked domains', () => {
    expect(candidateDomains(routing(criteria), { routed: ['a'], blocked: ['c'] })).toEqual(['b']);
  });
  it('excludes pass-2, manual and criterion-less domains even when a criterion names them', () => {
    const got = candidateDomains(routing(criteria), { routed: [], blocked: [] });
    for (const d of ['pm', 'man', 'nocrit']) expect(got).not.toContain(d);
  });
  it('is empty without criteria', () => {
    expect(candidateDomains(routing(), { routed: [], blocked: [] })).toEqual([]);
  });
});

describe('candidateCriteria and needsAiCall', () => {
  it('keeps a criterion with at least one candidate domain and narrows its domains', () => {
    const r = routing(criteria);
    const cands = candidateDomains(r, { routed: ['b'], blocked: [] });
    const got = candidateCriteria(r, cands);
    expect(got.map((g) => [g.criterion.id, g.domains])).toEqual([['c.a', ['a']], ['c.bc', ['c']]]);
  });
  it('drops criteria with no candidate domain', () => {
    const r = routing(criteria);
    expect(candidateCriteria(r, candidateDomains(r, { routed: ['a', 'b', 'c'], blocked: [] }))).toEqual([]);
  });
  it('needs no call when nothing is a candidate', () => {
    expect(needsAiCall(routing(criteria), { routed: ['a', 'b', 'c'], blocked: [] })).toBe(false);
    expect(needsAiCall(routing(criteria), { routed: [], blocked: ['a', 'b', 'c'] })).toBe(false);
    expect(needsAiCall(routing(), { routed: [], blocked: [] })).toBe(false);
  });
  it('needs a call when one candidate remains', () => {
    expect(needsAiCall(routing(criteria), { routed: ['a', 'b'], blocked: [] })).toBe(true);
  });
});

describe('evidenceConfidence', () => {
  it('is strong with two quotes from different sentences', () => {
    expect(evidenceConfidence([{ quote: 'one two three four', sentenceKey: 's1' }, { quote: 'five six seven eight', sentenceKey: 's2' }], [])).toBe('strong');
  });
  it('is plain with two quotes from the same sentence', () => {
    expect(evidenceConfidence([{ quote: 'one two three four', sentenceKey: 's1' }, { quote: 'five six seven eight', sentenceKey: 's1' }], [])).toBe('plain');
  });
  it('is strong with one quote holding a cue phrase, ignoring case', () => {
    expect(evidenceConfidence([{ quote: 'We will keep Patient Data on it', sentenceKey: 's1' }], ['patient data'])).toBe('strong');
  });
  it('is plain with one quote and no cue', () => {
    expect(evidenceConfidence([{ quote: 'we will keep records', sentenceKey: 's1' }], ['patient data'])).toBe('plain');
  });
  it('is plain with no evidence', () => {
    expect(evidenceConfidence([], ['x'])).toBe('plain');
  });
});

describe('criterionCues', () => {
  it('collects cue phrases of the criterion questions only, without repeats', () => {
    const qs = [
      { id: 'q1', cues: { phrases: ['a b', 'c d'] } },
      { id: 'q2', cues: { phrases: ['c d', 'e f'] } },
      { id: 'q3', cues: { phrases: ['zzz'] } },
      { id: 'q4' },
    ];
    expect(criterionCues(qs, crit('x', ['a'], { questionIds: ['q1', 'q2', 'q4'] }))).toEqual(['a b', 'c d', 'e f']);
  });
});

describe('planAdds (cap)', () => {
  const add = (id: string, confidence: 'strong' | 'plain', domains = [id]): ProposedAdd => ({ criterionId: `c.${id}`, domains, confidence });
  it('keeps nothing from nothing', () => {
    expect(planAdds([], 2)).toEqual({ kept: [], overCap: false });
  });
  it('keeps one or two adds, plain or not', () => {
    expect(planAdds([add('a', 'plain')], 2).kept).toHaveLength(1);
    const two = [add('a', 'plain'), add('b', 'strong')];
    expect(planAdds(two, 2)).toEqual({ kept: two, overCap: false });
  });
  it('three plain adds: none, over cap', () => {
    expect(planAdds([add('a', 'plain'), add('b', 'plain'), add('c', 'plain')], 2)).toEqual({ kept: [], overCap: true });
  });
  it('three adds with two strong: the two strong, in order', () => {
    const a = add('a', 'plain'), b = add('b', 'strong'), c = add('c', 'strong');
    expect(planAdds([a, b, c], 2)).toEqual({ kept: [b, c], overCap: true });
  });
  it('three strong adds: none', () => {
    expect(planAdds([add('a', 'strong'), add('b', 'strong'), add('c', 'strong')], 2)).toEqual({ kept: [], overCap: true });
  });
  it('counts a multi-domain add once', () => {
    const multi = add('m', 'plain', ['x', 'y', 'z']);
    const got = planAdds([multi, add('a', 'plain')], 2);
    expect(got.kept).toHaveLength(2);
    expect(got.overCap).toBe(false);
  });
  it('uses the given cap, not a fixed 2', () => {
    const three = [add('a', 'plain'), add('b', 'plain'), add('c', 'plain')];
    expect(planAdds(three, 3).kept).toHaveLength(3);
    expect(planAdds(three, 1).kept).toEqual([]);
  });
});

describe('routingAddsInputHash', () => {
  const base: RoutingAddsHashInput = {
    promptVersion: 'routingAdds@1',
    modelSetting: 'default',
    candidateDomains: ['a', 'b'],
    criteria: [{ id: 'c.a', text: 'T a' }, { id: 'c.b', text: 'T b' }],
    routingAnswers: [{ questionId: 'q1', value: 'yes' }, { questionId: 'q2', value: 'unsure' }],
    requestLines: [{ label: 'Describe', text: 'We want a robot.' }],
    keptCheckQuestionIds: ['q3'],
  };
  const h = (o: Partial<RoutingAddsHashInput> = {}) => routingAddsInputHash({ ...base, ...o });
  it('is a stable 64-hex string', () => {
    expect(h()).toMatch(/^[0-9a-f]{64}$/);
    expect(h()).toBe(h());
  });
  it('ignores the order of unordered inputs', () => {
    expect(h({ candidateDomains: ['b', 'a'], criteria: [...base.criteria].reverse(), routingAnswers: [...base.routingAnswers].reverse(), keptCheckQuestionIds: ['q3'] })).toBe(h());
    expect(h({ keptCheckQuestionIds: ['q4', 'q3'] })).toBe(h({ keptCheckQuestionIds: ['q3', 'q4'] }));
  });
  it('changes when any input changes', () => {
    const variants: Partial<RoutingAddsHashInput>[] = [
      { promptVersion: 'routingAdds@2' },
      { modelSetting: 'alternate' },
      { candidateDomains: ['a'] },
      { criteria: [{ id: 'c.a', text: 'T a' }, { id: 'c.b', text: 'T b changed' }] },
      { criteria: [{ id: 'c.a', text: 'T a' }, { id: 'c.z', text: 'T b' }] },
      { routingAnswers: [{ questionId: 'q1', value: 'no' }, { questionId: 'q2', value: 'unsure' }] },
      { routingAnswers: [{ questionId: 'q1', value: 'yes' }] },
      { requestLines: [{ label: 'Describe', text: 'We want a robot!' }] },
      { requestLines: [{ label: 'Other', text: 'We want a robot.' }] },
      { requestLines: [] },
      { keptCheckQuestionIds: [] },
    ];
    const seen = new Set([h()]);
    for (const v of variants) {
      const x = h(v);
      expect(seen.has(x)).toBe(false);
      seen.add(x);
    }
  });
  it('does not confuse field boundaries', () => {
    expect(h({ requestLines: [{ label: 'ab', text: 'c' }] })).not.toBe(h({ requestLines: [{ label: 'a', text: 'bc' }] }));
  });
});

describe('criterion prerequisites', () => {
  const cs = [
    crit('c.base', ['a', 'b'], { questionIds: ['q.base'] }),
    crit('c.dep', ['a', 'b', 'c'], { questionIds: ['q.dep'], requires: ['c.base'] }),
    crit('c.narrow', ['c'], { questionIds: ['q.narrow'], requires: ['c.base'] }),
    crit('c.chain', ['c'], { questionIds: ['q.chain'], requires: ['c.dep'] }),
  ];
  const item = (criterionId: string, domains: string[]) => ({ criterionId, domains });

  it('establishedByAnswers: yes and unsure count; no, unanswered and other values do not', () => {
    expect(establishedByAnswers({ questionIds: ['q'] }, { q: 'yes' })).toBe(true);
    expect(establishedByAnswers({ questionIds: ['q'] }, { q: 'unsure' })).toBe(true);
    expect(establishedByAnswers({ questionIds: ['q'] }, { q: 'no' })).toBe(false);
    expect(establishedByAnswers({ questionIds: ['q'] }, {})).toBe(false);
    expect(establishedByAnswers({ questionIds: ['p', 'q'] }, { p: 'no', q: 'yes' })).toBe(true);
    expect(establishedByAnswers({ questionIds: [] }, { q: 'yes' })).toBe(false);
  });

  it('drops a dependent alone when the answers do not establish the required criterion', () => {
    const dep = item('c.dep', ['a', 'b', 'c']);
    const r = resolvePrerequisites([dep], cs, { 'q.base': 'no' });
    expect(r.kept).toEqual([]);
    expect(r.unmet).toEqual([dep]);
  });

  it('keeps a dependent alone when the answers establish the required criterion (yes or unsure)', () => {
    for (const v of ['yes', 'unsure'] as const) {
      const dep = item('c.dep', ['a', 'b', 'c']);
      const r = resolvePrerequisites([dep], cs, { 'q.base': v });
      expect(r.kept).toEqual([dep]);
      expect(r.unmet).toEqual([]);
      expect(r.replaced).toEqual([]);
    }
  });

  it('keeps a dependent that arrives with the required add, as ONE add: the dependent replaces it when it routes all of its domains', () => {
    const base = item('c.base', ['a', 'b']);
    const dep = item('c.dep', ['a', 'b', 'c']);
    const r = resolvePrerequisites([base, dep], cs, {});
    expect(r.kept).toEqual([dep]);
    expect(r.replaced).toEqual([base]);
    expect(r.unmet).toEqual([]);
  });

  it('keeps both as two adds when the dependent does not route all of the required one`s domains', () => {
    const base = item('c.base', ['a', 'b']);
    const narrow = item('c.narrow', ['c']);
    const r = resolvePrerequisites([base, narrow], cs, {});
    expect(r.kept).toEqual([base, narrow]);
    expect(r.replaced).toEqual([]);
  });

  it('compares the domains that are candidates now, not the definition`s', () => {
    const base = item('c.base', ['a', 'b']);
    const dep = item('c.dep', ['a', 'c']);
    expect(resolvePrerequisites([base, dep], cs, {}).kept).toEqual([base, dep]);
  });

  it('settles a chain together: a dependent whose required add was itself dropped is dropped', () => {
    const chain = item('c.chain', ['c']);
    const dep = item('c.dep', ['a', 'b', 'c']);
    expect(resolvePrerequisites([chain, dep], cs, {}).unmet).toEqual([chain, dep]);
    const ok = resolvePrerequisites([chain, dep], cs, { 'q.base': 'yes' });
    expect(ok.unmet).toEqual([]);
    expect(ok.kept).toEqual([chain, dep]);
  });

  it('leaves criteria without requires alone', () => {
    const base = item('c.base', ['a', 'b']);
    expect(resolvePrerequisites([base], cs, {}).kept).toEqual([base]);
  });
});

describe('criterion prerequisites: established by the add\'s own words (evidenceTerms)', () => {
  const cs = [
    crit('c.base', ['a', 'b'], { questionIds: ['q.base'], evidenceTerms: ['patient', 'medical record', 'date of birth', 'personal information'] }),
    crit('c.dep', ['a', 'b', 'c'], { questionIds: ['q.dep'], requires: ['c.base'] }),
  ];
  const dep = (...evidenceTexts: string[]) => ({ criterionId: 'c.dep', domains: ['a', 'b', 'c'], evidenceTexts });

  it('keeps the dependent alone when a quote or its sentence names the subject, and says it was the evidence', () => {
    for (const t of ['The vendor keeps the patient list in its cloud', 'Their cloud holds our patients and their phone numbers', 'It stores the date of birth of each person', 'Medical records go to a hosting company']) {
      const d = dep(t);
      const r = resolvePrerequisites([d], cs, {});
      expect(r.kept, t).toEqual([d]);
      expect(r.unmet, t).toEqual([]);
      expect(r.by.get(d), t).toBe('evidence');
    }
  });

  it('judges the sentence the quote sits in as well as the quote', () => {
    const d = dep('hosted by an outside company', 'The patient reminders are hosted by an outside company.');
    expect(resolvePrerequisites([d], cs, {}).kept).toEqual([d]);
  });

  it('does not establish it from a term in a negated clause', () => {
    for (const t of ['No patient records leave the University', 'We will never send the medical record outside', 'The vendor gets nothing about any patient', 'It runs without personal information']) {
      const d = dep(t);
      const r = resolvePrerequisites([d], cs, {});
      expect(r.kept, t).toEqual([]);
      expect(r.unmet, t).toEqual([d]);
    }
  });

  it('judges every occurrence: a negated one does not hide a later plain one', () => {
    expect(establishedByEvidence(cs[0]!, ['No patient records leave, but patient names go to the vendor'])).toBe(true);
  });

  it('does not match bare general words, or a word that only contains a term', () => {
    for (const t of ['The vendor keeps all the data and records and information for staff and users', 'Our patience is wearing thin', 'The vendor hosts the booking tool for the clinic', 'impatient']) {
      expect(establishedByEvidence(cs[0]!, [t]), t).toBe(false);
    }
  });

  it('is case-insensitive and matches whole words only', () => {
    expect(establishedByEvidence(cs[0]!, ['PATIENT lists are shared'])).toBe(true);
    expect(establishedByEvidence(cs[0]!, ['Inpatient rooms are booked'])).toBe(false);
  });

  it('does nothing without evidence terms, evidence texts, or on a criterion that has neither', () => {
    expect(establishedByEvidence({}, ['patient'])).toBe(false);
    expect(establishedByEvidence({ evidenceTerms: [] }, ['patient'])).toBe(false);
    expect(establishedByEvidence(cs[0]!, undefined)).toBe(false);
    expect(resolvePrerequisites([{ criterionId: 'c.dep', domains: ['a'] }], cs, {}).unmet).toHaveLength(1);
  });

  it('orders the ways: answers first, then a co-arriving add, then the evidence', () => {
    const base = { criterionId: 'c.base', domains: ['a', 'b'], evidenceTexts: ['x'] };
    const d = dep('The vendor keeps the patient list');
    expect(resolvePrerequisites([d], cs, { 'q.base': 'yes' }).by.get(d)).toBe('answers');
    const both = resolvePrerequisites([base, d], cs, {});
    expect(both.by.get(d)).toBe('add');
    expect(both.kept).toEqual([d]);
    expect(both.replaced).toEqual([base]);
    expect(resolvePrerequisites([d], cs, {}).by.get(d)).toBe('evidence');
  });

  it('records no way for an item whose criterion requires nothing', () => {
    const b = { criterionId: 'c.base', domains: ['a', 'b'] };
    expect(resolvePrerequisites([b], cs, {}).by.size).toBe(0);
  });
});

describe('hasOwnEvidence (a criterion\'s own required words)', () => {
  const own = { ownEvidenceTerms: ['vendor', 'cloud'], ownCounterTerms: ['only our own'] };
  const q = (quote: string, sentence = quote) => [{ quote, sentence }];

  it('is true when the criterion has no ownEvidenceTerms (behaves as before)', () => {
    expect(hasOwnEvidence({}, q('anything at all here'))).toBe(true);
    expect(hasOwnEvidence({ ownEvidenceTerms: [] }, q('anything at all here'))).toBe(true);
  });

  it('is true when the quote or its sentence holds a term', () => {
    expect(hasOwnEvidence(own, q('The vendor keeps the patient list'))).toBe(true);
    expect(hasOwnEvidence(own, q('keeps the patient list safe', 'The list is kept in the cloud, keeps the patient list safe.'))).toBe(true);
  });

  it('is false when no term is there, or the term is negated', () => {
    expect(hasOwnEvidence(own, q('appointment dates and clinic names'))).toBe(false);
    expect(hasOwnEvidence(own, q('No vendor is involved in this tool'))).toBe(false);
    expect(hasOwnEvidence(own, [])).toBe(false);
  });

  it('is false when the sentence holds a counter term, even with a term', () => {
    expect(hasOwnEvidence(own, q('keeps appointment dates', 'The vendor tool keeps appointment dates and only our own schedulers see them.'))).toBe(false);
  });

  it('is true when another quote carries the evidence', () => {
    expect(hasOwnEvidence(own, [...q('only our own schedulers see them'), ...q('The vendor keeps the patient list')])).toBe(true);
  });
});
