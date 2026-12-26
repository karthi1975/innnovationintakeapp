// Word ranking: BM25 over stored term counts (ARCH-ai-assistance §2.0.1). Pure.

export const BM25_K1 = 1.2;
export const BM25_B = 0.75;

export interface Bm25Doc {
  id: string;
  terms: Readonly<Record<string, number>>;
  length: number;
}

/** Statistics of one filtered set. IDF is computed over this set only (ARCH §2.0.6 step 3). */
export interface Bm25Stats {
  n: number;
  avgLength: number;
  df: ReadonlyMap<string, number>;
}

export function buildStats(docs: readonly Bm25Doc[]): Bm25Stats {
  const df = new Map<string, number>();
  let total = 0;
  for (const d of docs) {
    total += d.length;
    for (const t of Object.keys(d.terms)) df.set(t, (df.get(t) ?? 0) + 1);
  }
  return { n: docs.length, avgLength: docs.length === 0 ? 0 : total / docs.length, df };
}

/** The usual non-negative form: ln(1 + (N - df + 0.5) / (df + 0.5)). */
export function idf(stats: Bm25Stats, term: string): number {
  const df = stats.df.get(term) ?? 0;
  return Math.log(1 + (stats.n - df + 0.5) / (df + 0.5));
}

/** BM25 of `doc` for the query terms (each query term once). */
export function bm25Score(stats: Bm25Stats, queryTerms: Iterable<string>, doc: Pick<Bm25Doc, 'terms' | 'length'>): number {
  const norm = stats.avgLength === 0 ? 1 : 1 - BM25_B + (BM25_B * doc.length) / stats.avgLength;
  let score = 0;
  for (const t of new Set(queryTerms)) {
    // Own words only: every object also has a `constructor`, which is not a count.
    const tf = Object.hasOwn(doc.terms, t) ? doc.terms[t] : undefined;
    if (!tf) continue;
    score += (idf(stats, t) * tf * (BM25_K1 + 1)) / (tf + BM25_K1 * norm);
  }
  return score;
}

/** Documents with a score above zero, best first (ties by id). */
export function rankByWords(stats: Bm25Stats, queryTerms: Iterable<string>, docs: readonly Bm25Doc[]): { id: string; score: number }[] {
  const q = [...new Set(queryTerms)];
  return docs
    .map((d) => ({ id: d.id, score: bm25Score(stats, q, d) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1));
}
