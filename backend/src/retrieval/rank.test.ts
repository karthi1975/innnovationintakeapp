import { describe, expect, it } from 'vitest';
import { bm25Score, buildStats, idf, rankByWords, type Bm25Doc } from './bm25.ts';
import { rrf } from './fuse.ts';
import { comparable, cosine, rankByMeaning } from './vector.ts';
import { termCounts } from './indexText.ts';

const doc = (id: string, text: string): Bm25Doc => ({ id, ...termCounts({ text, title: '' }) });

describe('bm25', () => {
  const docs = [doc('a', 'badge printers urgent care desk'), doc('b', 'badge scanners lobby'), doc('c', 'garage lighting sensors')];
  const stats = buildStats(docs);

  it('ranks the document with more of the rare query words first and drops zero scores', () => {
    const r = rankByWords(stats, ['badge', 'printer'], docs);
    expect(r.map((x) => x.id)).toEqual(['a', 'b']);
    expect(r[0]!.score).toBeGreaterThan(r[1]!.score);
  });

  it('gives a rarer word a higher idf', () => {
    expect(idf(stats, 'printer')).toBeGreaterThan(idf(stats, 'badge'));
  });

  it('is not changed by a longer document of the same match (length normalisation)', () => {
    const short = doc('s', 'badge printers');
    const long = doc('l', `badge printers ${'filler '.repeat(40)}`);
    const st = buildStats([short, long, doc('x', 'other things')]);
    expect(bm25Score(st, ['badge'], short)).toBeGreaterThan(bm25Score(st, ['badge'], long));
  });

  it('handles an empty set', () => {
    expect(buildStats([])).toEqual({ n: 0, avgLength: 0, df: new Map() });
  });
});

describe('vector', () => {
  const v = (...n: number[]) => new Float32Array(n);
  it('computes cosine, 0 for zero vectors, undefined for different sizes', () => {
    expect(cosine(v(1, 0), v(1, 0))).toBeCloseTo(1);
    expect(cosine(v(1, 0), v(0, 1))).toBeCloseTo(0);
    expect(cosine(v(0, 0), v(1, 1))).toBe(0);
    expect(cosine(v(1), v(1, 1))).toBeUndefined();
  });
  it('ignores a vector from another model, and ranks the rest', () => {
    const subject = { vector: v(1, 0), vectorModel: 'm' };
    const entries = [
      { id: 'near', vector: v(0.9, 0.1), vectorModel: 'm' },
      { id: 'far', vector: v(0, 1), vectorModel: 'm' },
      { id: 'other', vector: v(1, 0), vectorModel: 'old' },
      { id: 'none' },
    ];
    expect(comparable(subject, entries[2]!)).toBe(false);
    expect(rankByMeaning(subject, entries).map((r) => r.id)).toEqual(['near', 'far']);
  });
});

describe('rrf', () => {
  it('sums 1/(60+rank) over the lists', () => {
    const r = rrf([['a', 'b'], ['b', 'c']]);
    expect(r.map((x) => x.id)).toEqual(['b', 'a', 'c']);
    expect(r[0]!.score).toBeCloseTo(1 / 62 + 1 / 61);
    expect(r[1]!.score).toBeCloseTo(1 / 61);
  });
  it('is stable on ties and handles no lists', () => {
    expect(rrf([['b'], ['a']]).map((x) => x.id)).toEqual(['a', 'b']);
    expect(rrf([])).toEqual([]);
  });
});

describe('a word that is also the name of something every object has', () => {
  it('counts like any other word: it neither drops a match nor finds one', () => {
    const docs = [doc('a', 'badge printers for the desk'), doc('b', 'constructor training for the desk'), doc('c', 'garage lighting')];
    const stats = buildStats(docs);
    expect(rankByWords(stats, ['constructor', 'badge'], docs).map((r) => r.id).sort()).toEqual(['a', 'b']);
    expect(bm25Score(stats, ['constructor'], docs[0]!)).toBe(0);
    expect(rankByWords(stats, ['constructor', 'badge'], docs).every((r) => Number.isFinite(r.score))).toBe(true);
  });
});
