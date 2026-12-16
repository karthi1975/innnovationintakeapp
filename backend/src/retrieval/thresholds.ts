// Gate values (ARCH-ai-assistance §2.0.6 step 5). They come from the evaluation set, never from a guess (§6).
// tauWords was set by IR-A11 and tauMeaning by IR-A12 (both below).

export interface Thresholds {
  /** Least word score divided by the subject's own word score. null = unset: the words path keeps nothing. */
  tauWords: number | null;
  /** Least cosine. null = unset: the meaning path keeps nothing. */
  tauMeaning: number | null;
  /**
   * The model and size tauMeaning was tuned for. Omitted = EMBEDDING_MODEL and EMBEDDING_DIMENSIONS (the shipped pair). A stored
   * vector of another model or size is never compared with it: that entry is ranked by words only.
   */
  meaningModel?: string;
  meaningDims?: number;
}

/**
 * tauWords = 0.48: run on 2026-12-15 (`npm run ai:eval-similar --workspace backend`, words only, no AI), tuned on the odd-numbered
 * (tuning) cases of the E-SIM set in backend/src/ai/evals/similar and reported on the even-numbered (held-out) ones. Re-tuned after the
 * indexed text was changed to the answers only (question labels are no longer indexed, so they make no terms and no shared phrases;
 * the earlier value was 0.477).
 *   - Tuning half: shared-word pairs found 6 of 6; unrelated items shown 0 (P4 limit 2). Every value from 0.207 to 0.753 satisfied it; the middle was taken.
 *   - Held-out half: shared-word pairs found 4 of 4 (P3 words only, limit 0.8); unrelated items shown 0 of 5 queries (P4, limit 2).
 *     Paraphrase pairs found 0 of 6, as expected: finding those is the meaning layer's job (tauMeaning, IR-A12).
 *     Items shown whose two answers share no phrase: 0 of 4.
 * A test (similarEval.test.ts) fails if this value no longer equals what the tuning half gives.
 */

/**
 * tauMeaning = 0.58: real run on 2026-12-15 on the University HIPAA endpoint, 40 made-up requests, tuned on the tuning half and tested
 * on the held-out half (ARCH-ai-assistance §6). The value belongs to text-embedding-3-large with 3,072 dimensions (EMBEDDING_MODEL and
 * EMBEDDING_DIMENSIONS), the model the §6 rule chose:
 *   - text-embedding-3-large: tauMeaning 0.580 (feasible range 0.468 to 0.691); held-out duplicates found 10 of 10 (paraphrase 6 of 6),
 *     unrelated items shown 0, related items shown on 5 of 5 related queries (not gated). P3 PASS, P4 PASS.
 *   - text-embedding-3-small (not used): tauMeaning 0.588 (feasible 0.490 to 0.686); held-out duplicates found 8 of 10 (paraphrase 4 of 6),
 *     unrelated shown 0. P3 FAIL, P4 PASS.
 * Caution: the held-out half has only 6 paraphrase cases, so "6 of 6" is a small sample.
 * The value and the model are tied: `search` compares only vectors of `meaningModel` and `meaningDims`, so a stored vector made by
 * another model or size is never compared (that entry is words only, and is embedded again on the next reindex).
 */
export const THRESHOLDS: Thresholds = { tauWords: 0.48, tauMeaning: 0.58 };
