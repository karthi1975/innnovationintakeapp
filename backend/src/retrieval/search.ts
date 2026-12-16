// The retrieval core (ARCH-ai-assistance §2.0.6 steps 3 to 6 and 8). Pure over in-memory entries: no network, no store, no AI call.
// The caller authorises the subject request first (step 1) and loads the entries (step 2). `resolve` is step 7 plus the live text
// for step 8: it returns undefined for a candidate the reader may not open, and that candidate is dropped silently.
import { EMBEDDING_DIMENSIONS, EMBEDDING_MODEL, type IndexEntryBase, type RequestIndexEntry } from '@intake/shared/ports/index';
import { bm25Score, buildStats, rankByWords } from './bm25.ts';
import { explain, type Explanation } from './explain.ts';
import { rrf } from './fuse.ts';
import { THRESHOLDS, type Thresholds } from './thresholds.ts';
import { rankByMeaning } from './vector.ts';

export const DEFAULT_LIMIT_STAFF = 5;
export const DEFAULT_LIMIT_DOMAIN = 3;

export type SearchScope = { kind: 'staff' } | { kind: 'domain'; domain: string };

/** The subject's own index data (words from `termCounts`, vector when it has one). */
export interface SearchSubject {
  id: string;
  terms: IndexEntryBase['terms'];
  length: number;
  vector?: Float32Array | undefined;
  vectorModel?: string | undefined;
  vectorDims?: number | undefined;
}

/** Live text of a request, read after the access check. */
export interface LiveText {
  /** The indexed text (the answers only, never the question labels). */
  text: string;
  /** The problem statement answer, for excerpts. */
  problem?: string | undefined;
}

export interface SearchInput {
  subject: SearchSubject;
  subjectLive: LiveText;
  entries: readonly RequestIndexEntry[];
  scope: SearchScope;
  /** Default: 5 for staff, 3 for a domain. */
  limit?: number;
  /** Default: the shipped (unset) thresholds. */
  thresholds?: Thresholds;
  /** Live re-check and text of one candidate; undefined drops it. Called in rank order until `limit` are kept. */
  resolve: (id: string) => LiveText | undefined | Promise<LiveText | undefined>;
}

export interface SimilarMatch {
  id: string;
  /** 1-based position in the result. */
  rank: number;
  /** meaning: shown by two excerpts (no shared words). wordsAndMeaning: shared words shown and the meaning gate passed. words: shared words shown, meaning gate not passed. */
  matchedBy: 'words' | 'meaning' | 'wordsAndMeaning';
  /** Always present: a match is never only a score. */
  explanation: Explanation;
  /** For metrics and tests; the screen shows the explanation. */
  score: number;
  wordRatio: number;
  cosine?: number;
}

export interface SearchResult {
  matches: SimilarMatch[];
  /** 'wordsAndMeaning' when the meaning layer was used: the subject's vector was compared with at least one entry, or there was nothing to compare it with. Else 'words' (the panel says so). */
  rankedBy: 'words' | 'wordsAndMeaning';
}

/** Step 3: the access filter. The only place entries are dropped, and it runs before any statistic or score is computed. */
export function filterEntries(subjectId: string, entries: readonly RequestIndexEntry[], scope: SearchScope): RequestIndexEntry[] {
  return entries.filter((e) => e.id !== subjectId && (scope.kind === 'staff' || e.access.domains.includes(scope.domain as never)));
}

export async function search(input: SearchInput): Promise<SearchResult> {
  const { subject, scope } = input;
  const thresholds = input.thresholds ?? THRESHOLDS;
  const limit = input.limit ?? (scope.kind === 'domain' ? DEFAULT_LIMIT_DOMAIN : DEFAULT_LIMIT_STAFF);
  const entries = filterEntries(subject.id, input.entries, scope);
  const stats = buildStats(entries);

  // tauMeaning belongs to one model and size: a vector of any other is never compared (that entry stays words only).
  const model = thresholds.meaningModel ?? EMBEDDING_MODEL;
  const dims = thresholds.meaningDims ?? EMBEDDING_DIMENSIONS;
  const ofModel = <T extends { vector?: Float32Array | undefined; vectorModel?: string | undefined; vectorDims?: number | undefined }>(x: T): boolean =>
    x.vector !== undefined && (x.vectorModel ?? EMBEDDING_MODEL) === model && x.vector.length === dims && (x.vectorDims === undefined || x.vectorDims === dims);
  const subjectVector = ofModel(subject) ? { ...subject, vectorModel: model } : { ...subject, vector: undefined };
  const meaningList = rankByMeaning(subjectVector, entries.filter(ofModel));
  // Whether the meaning layer was used for this search: the subject has a comparable vector and no entry stood in the way of
  // comparing it (an empty list, for example a domain with no past requests, says nothing against it). Independent of the item count.
  const rankedBy = subjectVector.vector !== undefined && (entries.length === 0 || meaningList.length > 0) ? 'wordsAndMeaning' : 'words';
  const empty: SearchResult = { matches: [], rankedBy };
  if (limit <= 0 || entries.length === 0) return empty;

  const queryTerms = Object.keys(subject.terms);
  const wordList = rankByWords(stats, queryTerms, entries);
  const own = bm25Score(stats, queryTerms, subject);
  const wordScore = new Map(wordList.map((r) => [r.id, r.score]));
  const cos = new Map(meaningList.map((r) => [r.id, r.cosine]));

  const passesWords = (id: string): boolean =>
    thresholds.tauWords !== null && own > 0 && (wordScore.get(id) ?? 0) / own >= thresholds.tauWords;
  const passesMeaning = (id: string): boolean => thresholds.tauMeaning !== null && (cos.get(id) ?? -Infinity) >= thresholds.tauMeaning;

  const fused = rrf([wordList.map((r) => r.id), meaningList.map((r) => r.id)]);
  const matches: SimilarMatch[] = [];
  for (const { id, score } of fused) {
    if (matches.length >= limit) break;
    const byWords = passesWords(id);
    const byMeaning = passesMeaning(id);
    if (!byWords && !byMeaning) continue;
    const live = await input.resolve(id);
    if (live === undefined) continue;
    const explanation = explain({
      subjectText: input.subjectLive.text,
      otherText: live.text,
      subjectProblem: input.subjectLive.problem,
      otherProblem: live.problem,
      stats,
      meaningMatched: byMeaning,
      wordsMatched: byWords,
    });
    if (explanation === undefined) continue;
    // The word gate also needs a shared phrase (ARCH §2.0.6 step 5); a match by meaning does not.
    if (!byMeaning && explanation.kind !== 'phrases') continue;
    const c = cos.get(id);
    matches.push({
      id,
      rank: matches.length + 1,
      // The label follows what is shown (ADR-A6): shared words on display are never labelled "meaning" alone.
      matchedBy: explanation.kind === 'meaning' ? 'meaning' : byMeaning ? 'wordsAndMeaning' : 'words',
      explanation,
      score,
      wordRatio: own > 0 ? (wordScore.get(id) ?? 0) / own : 0,
      ...(c !== undefined ? { cosine: c } : {}),
    });
  }
  return { matches, rankedBy };
}

