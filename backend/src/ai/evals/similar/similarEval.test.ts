// IR-A11: E-SIM, the words layer and the harness (ARCH-ai-assistance §6, C3). No network, no AI: words are deterministic and the only
// vectors here come from the hashed bag-of-words fake or are made by hand.
import { describe, expect, it } from 'vitest';
import { sharedPhrases } from '@intake/shared/engine/text/index';
import { EMBEDDING_MODEL } from '@intake/shared/ports/index';
import { search } from '../../../retrieval/search.ts';
import { THRESHOLDS } from '../../../retrieval/thresholds.ts';
import { FakeEmbeddingClient } from '../../../../test/fakes/llm/FakeEmbeddingClient.ts';
import { CASES, REQUESTS, halfOf, type CaseKind } from './cases.ts';
import { buildCorpus, candidatesFor, collect, textOf } from './run.ts';
import {
  P3_MIN_RECALL_BOTH, P3_MIN_RECALL_WORDS, P4_MAX_UNRELATED_SHOWN, MODEL_LARGE, MODEL_SMALL,
  metrics, rules, selectModel, shownFor, tuneMeaning, tuneWords, type QueryResult,
} from './score.ts';

const count = <T,>(xs: readonly T[], f: (x: T) => boolean): number => xs.filter(f).length;
const byId = (id: string) => REQUESTS.find((r) => r.id === id)!;
const answersOf = (id: string): string => Object.values(byId(id).answers).join('\n');

describe('the E-SIM set', () => {
  it('has 40 made-up requests: 10 duplicate pairs (5 sharing words, 5 paraphrase), 10 related, 10 unrelated', () => {
    expect(REQUESTS).toHaveLength(40);
    expect(new Set(REQUESTS.map((r) => r.id)).size).toBe(40);
    const kind = (k: CaseKind) => count(REQUESTS, (r) => r.kind === k);
    expect([kind('duplicateWords'), kind('duplicateParaphrase'), kind('related'), kind('unrelated')]).toEqual([10, 10, 10, 10]);
    for (const k of ['duplicateWords', 'duplicateParaphrase'] as const) {
      const numbers = REQUESTS.filter((r) => r.kind === k).map((r) => r.number);
      for (const n of new Set(numbers)) expect(count(numbers, (x) => x === n), `${k} ${n}`).toBe(2);
    }
  });

  it('has one case per request, split by odd (tuning) and even (held-out) number, and a pair is never split', () => {
    expect(CASES).toHaveLength(40);
    expect(count(CASES, (c) => c.half === 'tuning')).toBe(20);
    expect(count(CASES, (c) => c.half === 'heldOut')).toBe(20);
    for (const c of CASES) expect(c.half).toBe(halfOf(c.number));
    for (const c of CASES.filter((x) => x.expected.length > 0)) {
      const mate = CASES.find((o) => o.queryId === c.expected[0])!;
      expect(mate.half).toBe(c.half);
      expect(mate.expected).toEqual([c.queryId]);
    }
    const perHalf = (half: string, k: CaseKind) => count(CASES, (c) => c.half === half && c.kind === k);
    expect([perHalf('tuning', 'duplicateWords'), perHalf('heldOut', 'duplicateWords')]).toEqual([6, 4]);
    expect([perHalf('tuning', 'duplicateParaphrase'), perHalf('heldOut', 'duplicateParaphrase')]).toEqual([4, 6]);
    expect([perHalf('tuning', 'related'), perHalf('heldOut', 'related')]).toEqual([5, 5]);
    expect([perHalf('tuning', 'unrelated'), perHalf('heldOut', 'unrelated')]).toEqual([5, 5]);
  });

  it('is made up: no address, link, long number or a real-looking name', () => {
    for (const r of REQUESTS) for (const a of Object.values(r.answers)) expect(a, r.id).not.toMatch(/@|https?:|www\.|\b\d{5,}\b/);
  });

  it('paraphrase pairs share no phrase in their answers; shared-word pairs do', () => {
    for (const r of REQUESTS.filter((x) => x.kind === 'duplicateParaphrase')) {
      const mate = CASES.find((c) => c.queryId === r.id)!.expected[0]!;
      expect(sharedPhrases(answersOf(r.id), answersOf(mate)), r.id).toEqual([]);
    }
    for (const r of REQUESTS.filter((x) => x.kind === 'duplicateWords')) {
      const mate = CASES.find((c) => c.queryId === r.id)!.expected[0]!;
      expect(sharedPhrases(answersOf(r.id), answersOf(mate)).length, r.id).toBeGreaterThan(0);
    }
  });

  it('never indexes the approved-sponsor field or other questions: the indexed text has only the four answers', () => {
    for (const r of REQUESTS) {
      const lines = textOf(r).text.split('\n');
      expect(lines, r.id).toHaveLength(4);
      expect(lines[0], r.id).toContain(r.answers['basics.title']);
    }
  });
});

describe('words only: tuned on the tuning half, tested on the held-out half', () => {
  it('tau_words shipped in thresholds.ts is what the tuning half gives, and it is set', async () => {
    const rs = await collect();
    const tuned = tuneWords(rs);
    expect(tuned.tau).not.toBeNull();
    expect(THRESHOLDS.tauWords).toBe(tuned.tau);
    expect(THRESHOLDS.tauMeaning).toBe(0.58); // set from the PM's real run of 2026-12-15 (text-embedding-3-large); see thresholds.ts
  });

  it('tuning reads the tuning half only: scrambling the held-out half changes nothing', async () => {
    const rs = await collect();
    const scrambled: QueryResult[] = rs.map((r) =>
      r.case.half === 'tuning' ? r : { ...r, candidates: r.candidates.map((c) => ({ ...c, wordRatio: 1 - c.wordRatio, hasPhrases: !c.hasPhrases })) },
    );
    expect(tuneWords(scrambled)).toEqual(tuneWords(rs));
  });

  it('P3 (words only, shared-word pairs, 0.8) and P4 (at most 2 unrelated shown) hold on the held-out half, and on the tuning half', async () => {
    const rs = await collect();
    const gates = { tauWords: THRESHOLDS.tauWords, tauMeaning: null };
    for (const half of ['heldOut', 'tuning'] as const) {
      const m = metrics(rs, gates, half);
      expect(m.duplicateWords.queries, half).toBeGreaterThanOrEqual(4);
      expect(m.duplicateWords.recall, half).toBeGreaterThanOrEqual(P3_MIN_RECALL_WORDS);
      expect(m.unrelated.shown, half).toBeLessThanOrEqual(P4_MAX_UNRELATED_SHOWN);
      expect(rules(m, 'words')).toEqual({ p3: true, p4: true });
    }
  });

  it('paraphrase-only pairs are NOT found by words (that is what the meaning layer is for), so the combined P3 does not hold without it', async () => {
    const rs = await collect();
    const gates = { tauWords: THRESHOLDS.tauWords, tauMeaning: null };
    const held = metrics(rs, gates, 'heldOut');
    expect(held.duplicateParaphrase.queries).toBe(6);
    expect(held.duplicateParaphrase.found).toBe(0);
    expect(rules(held, 'both').p3).toBe(false);
    // ... and without any threshold the words still do not rank a paraphrase mate above the gate.
    for (const q of rs.filter((r) => r.case.kind === 'duplicateParaphrase')) {
      const mate = q.candidates.find((c) => q.case.expected.includes(c.id));
      expect(mate === undefined || mate.wordRatio < (THRESHOLDS.tauWords as number), q.case.id).toBe(true);
    }
  });

  it('related requests (same product name, a different need) are reported, not gated', async () => {
    const rs = await collect();
    const m = metrics(rs, { tauWords: THRESHOLDS.tauWords, tauMeaning: null }, 'heldOut');
    expect(m.related.queries).toBe(5);
    expect(m.related.shown).toBeGreaterThanOrEqual(0);
  });

  it('the gate in score.ts is the gate in `search`: same items for every case at the shipped value', async () => {
    const rs = await collect();
    const corpus = buildCorpus();
    const gates = { tauWords: THRESHOLDS.tauWords, tauMeaning: null };
    for (const q of rs) {
      const subject = corpus.entries.find((e) => e.id === q.case.queryId)!;
      const real = await search({
        subject: { id: subject.id, terms: subject.terms, length: subject.length },
        subjectLive: corpus.live.get(subject.id)!,
        entries: corpus.entries,
        scope: { kind: 'staff' },
        thresholds: gates,
        resolve: (id) => corpus.live.get(id),
      });
      expect(real.matches.map((m) => m.id), q.case.id).toEqual(shownFor(q, gates).map((c) => c.id));
    }
  });

  it('P2: every item shown has a shared phrase (the explanation is never a bare score)', async () => {
    const corpus = buildCorpus();
    for (const c of CASES) {
      const subject = corpus.entries.find((e) => e.id === c.queryId)!;
      const real = await search({
        subject: { id: subject.id, terms: subject.terms, length: subject.length },
        subjectLive: corpus.live.get(subject.id)!, entries: corpus.entries, scope: { kind: 'staff' },
        thresholds: THRESHOLDS, resolve: (id) => corpus.live.get(id),
      });
      for (const m of real.matches) {
        expect(m.explanation.kind, c.id).toBe('phrases');
        if (m.explanation.kind === 'phrases') expect(m.explanation.phrases.length, c.id).toBeGreaterThan(0);
      }
    }
  });

  it('fixed: the indexed text holds the answers only, so two unrelated requests share no phrase through the question labels', async () => {
    // Before, "Label: answer" lines made "business problem trying solve" a shared phrase between unrelated requests.
    expect(sharedPhrases(textOf(byId('unr03')).text, textOf(byId('dw02a')).text)).toEqual([]);
    expect(sharedPhrases(answersOf('unr03'), answersOf('dw02a'))).toEqual([]);
  });
});

describe('P1: nothing is shown that the actor cannot open, and no hidden count', () => {
  const readable = (domain: string) => (id: string) => byId(id).domains.includes(domain as never);

  it('in a domain view only items the domain reviews are shown; the same-need request reviewed by another domain stays out', async () => {
    const corpus = buildCorpus();
    const c = CASES.find((x) => x.queryId === 'dw02a')!;
    const staff = await candidatesFor(corpus, c);
    expect(staff.map((x) => x.id)).toContain('dw02b');
    const domain = await candidatesFor(corpus, c, { kind: 'domain', domain: 'security' }, readable('security'));
    expect(domain.map((x) => x.id)).not.toContain('dw02b');
  });

  it('for every case and domain, every item shown is one that domain can open', async () => {
    const corpus = buildCorpus();
    for (const domain of ['security', 'legal', 'applications']) {
      for (const c of CASES) {
        const got = await candidatesFor(corpus, c, { kind: 'domain', domain }, readable(domain));
        for (const g of got) expect(byId(g.id).domains, `${c.id} ${domain}`).toContain(domain);
      }
    }
  });

  it('an item the live check refuses is dropped silently and the result carries no count of what was hidden', async () => {
    const corpus = buildCorpus();
    const c = CASES.find((x) => x.queryId === 'dw01a')!;
    const subject = corpus.entries.find((e) => e.id === c.queryId)!;
    const result = await search({
      subject: { id: subject.id, terms: subject.terms, length: subject.length },
      subjectLive: corpus.live.get(subject.id)!, entries: corpus.entries, scope: { kind: 'staff' }, thresholds: THRESHOLDS,
      resolve: (id) => (id === 'dw01b' ? undefined : corpus.live.get(id)),
    });
    expect(result.matches.map((m) => m.id)).not.toContain('dw01b');
    expect(Object.keys(result).sort()).toEqual(['matches', 'rankedBy']);
  });
});

describe('the scorer can fail', () => {
  it('a gate that keeps everything fails P4; a gate that keeps nothing fails P3', async () => {
    const rs = await collect();
    const open = metrics(rs, { tauWords: 0, tauMeaning: null }, 'heldOut');
    expect(rules(open, 'words').p4).toBe(false);
    expect(open.unrelated.shown).toBeGreaterThan(P4_MAX_UNRELATED_SHOWN);
    const closed = metrics(rs, { tauWords: 5, tauMeaning: null }, 'heldOut');
    expect(rules(closed, 'words').p3).toBe(false);
    expect(closed.duplicateWords.found).toBe(0);
    const unset = metrics(rs, { tauWords: null, tauMeaning: null }, 'heldOut');
    expect(unset.duplicates.found).toBe(0);
  });

  it('tuning returns null when no value can satisfy the rules', () => {
    const q = (id: string, kind: CaseKind, expected: string[], ratios: [string, number][]): QueryResult => ({
      case: { id, kind, number: 1, half: 'tuning', queryId: id, expected },
      candidates: ratios.map(([cid, wordRatio]) => ({ id: cid, wordRatio, hasPhrases: true })),
    });
    // The mate scores below three unrelated items that the same value would also show: P3 and P4 cannot both hold.
    const rs = [
      q('a', 'duplicateWords', ['b'], [['x', 0.9], ['b', 0.2]]),
      ...['u1', 'u2', 'u3'].map((u) => q(u, 'unrelated', [], [['x', 0.5], ['y', 0.4], ['z', 0.3]])),
    ];
    const t = tuneWords(rs);
    expect(t.tau).toBeNull();
  });

  it('the model rule: -small unless it fails P3 or P4 and -large passes', () => {
    const good = { p3: true, p4: true };
    expect(selectModel(good, good)).toBe(MODEL_SMALL);
    expect(selectModel(good, { p3: false, p4: false })).toBe(MODEL_SMALL);
    expect(selectModel({ p3: false, p4: true }, good)).toBe(MODEL_LARGE);
    expect(selectModel({ p3: true, p4: false }, good)).toBe(MODEL_LARGE);
    expect(selectModel({ p3: false, p4: true }, { p3: true, p4: false })).toBe('neither');
    expect(selectModel({ p3: false, p4: false }, { p3: false, p4: false })).toBe('neither');
  });
});

describe('words and meaning together (harness, with fake and hand-made vectors; the real numbers come from the PM run)', () => {
  /** Mates share a topic direction, related requests lean toward their pair, unrelated ones have their own direction. */
  const topicVectors = () => {
    const dims = 64;
    const byIdVec = new Map<string, Float32Array>();
    const pairTopic = (r: (typeof REQUESTS)[number]) => (r.kind === 'duplicateWords' ? r.number - 1 : r.kind === 'duplicateParaphrase' ? r.number - 1 : r.kind === 'related' ? r.number - 1 : 10 + r.number);
    for (const r of REQUESTS) {
      const v = new Float32Array(dims);
      v[pairTopic(r)] = 1;
      v[30 + (r.id.charCodeAt(r.id.length - 1) % 20)]! += r.kind === 'related' ? 0.9 : 0.15; // a related request is only partly aligned
      byIdVec.set(r.id, v);
    }
    return { model: EMBEDDING_MODEL, byId: byIdVec };
  };

  it('tau_meaning is tuned on the tuning half; with meaning the paraphrase pairs are found and P3 (0.9) and P4 hold on the held-out half', async () => {
    const rs = await collect(topicVectors());
    const tw = THRESHOLDS.tauWords;
    const t = tuneMeaning(rs, tw);
    expect(t.tau).not.toBeNull();
    const held = metrics(rs, { tauWords: tw, tauMeaning: t.tau }, 'heldOut');
    expect(held.duplicates.recall).toBeGreaterThanOrEqual(P3_MIN_RECALL_BOTH);
    expect(held.duplicateParaphrase.found).toBe(held.duplicateParaphrase.queries);
    expect(held.unrelated.shown).toBeLessThanOrEqual(P4_MAX_UNRELATED_SHOWN);
    expect(rules(held, 'both')).toEqual({ p3: true, p4: true });
  });

  it('the gate with meaning is the gate in `search`', async () => {
    const vectors = topicVectors();
    const rs = await collect(vectors);
    const corpus = buildCorpus(REQUESTS, vectors);
    const gates = { tauWords: THRESHOLDS.tauWords, tauMeaning: 0.7, meaningDims: 64 }; // the hand-made vectors have 64 dimensions
    for (const q of rs) {
      const s = corpus.entries.find((e) => e.id === q.case.queryId)!;
      const real = await search({
        subject: { id: s.id, terms: s.terms, length: s.length, vector: s.vector, vectorModel: s.vectorModel, vectorDims: s.vectorDims },
        subjectLive: corpus.live.get(s.id)!, entries: corpus.entries, scope: { kind: 'staff' }, thresholds: gates, resolve: (id) => corpus.live.get(id),
      });
      expect(real.matches.map((m) => m.id), q.case.id).toEqual(shownFor(q, gates).map((c) => c.id));
    }
  });

  it('works end to end with the fake embedding client (hashed bag of words: paraphrases stay apart, shared-word pairs come close)', async () => {
    const client = new FakeEmbeddingClient();
    const res = await client.embed({ texts: REQUESTS.map((r) => textOf(r).text) });
    const byIdVec = new Map(REQUESTS.map((r, i) => [r.id, res.vectors[i]!]));
    const rs = await collect({ model: EMBEDDING_MODEL, byId: byIdVec });
    const fakeCos = (q: string) => rs.find((r) => r.case.queryId === q)!.candidates.find((c) => c.id === (CASES.find((x) => x.queryId === q)!.expected[0]))?.cosine ?? 0;
    expect(fakeCos('dw03a')).toBeGreaterThan(fakeCos('dp06a'));
    expect(rs.every((r) => r.candidates.every((c) => c.cosine !== undefined))).toBe(true);
  });
});
