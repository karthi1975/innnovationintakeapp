// Runs the evaluation cases through the real retrieval core (`search`) and records every candidate with its word ratio and cosine,
// before any gate. The gates are then applied in score.ts (the same rule as `search`; similarEval.test.ts proves they agree).
// No network, no store, no AI call: vectors, when there are any, are handed in.
import { IT_REQUEST_DEFINITION } from '@intake/shared/definitions/seed/index';
import type { Definition, RetrievalCorpusConfig } from '@intake/shared/definitions/types';
import type { RequestIndexEntry } from '@intake/shared/ports/index';
import { sharedPhrases } from '@intake/shared/engine/text/index';
import { indexText, termCounts } from '../../../retrieval/indexText.ts';
import { search, type LiveText, type SearchScope } from '../../../retrieval/search.ts';
import { CASES, EVAL_QUESTION_IDS, REQUESTS, type EvalCase, type EvalRequest } from './cases.ts';
import type { Candidate, QueryResult } from './score.ts';

export const EVAL_CORPUS: RetrievalCorpusConfig = { id: 'requests', kind: 'requests', questionIds: [...EVAL_QUESTION_IDS], audience: 'staff' };
const DEFINITION: Pick<Definition, 'questions'> = IT_REQUEST_DEFINITION;

/** The text a request is indexed (and embedded) from: the same function the app uses. */
export function textOf(r: EvalRequest): { text: string; title: string } {
  return indexText(DEFINITION, EVAL_CORPUS, r.answers);
}

export interface Vectors {
  model: string;
  byId: ReadonlyMap<string, Float32Array>;
}

export interface Corpus {
  entries: RequestIndexEntry[];
  live: Map<string, LiveText>;
}

export function buildCorpus(requests: readonly EvalRequest[] = REQUESTS, vectors?: Vectors): Corpus {
  const entries: RequestIndexEntry[] = [];
  const live = new Map<string, LiveText>();
  for (const r of requests) {
    const t = textOf(r);
    const v = vectors?.byId.get(r.id);
    entries.push({
      id: r.id,
      reference: `EVAL-${r.id}`,
      ...termCounts(t),
      fieldsHash: 'eval',
      indexedAt: '2026-12-15T00:00:00Z' as never,
      access: { domains: r.domains },
      stage: 'decided',
      submittedAt: '2026-12-01T00:00:00Z' as never,
      submissionVersion: 1,
      ...(v !== undefined && vectors !== undefined ? { vector: v, vectorModel: vectors.model, vectorDims: v.length } : {}),
    });
    live.set(r.id, { text: t.text, problem: r.answers['strat.problem'] });
  }
  return { entries, live };
}

/** Every candidate for one case under a scope, ungated (τ_words 0, τ_meaning -1), best first as `search` ranks them. */
export async function candidatesFor(corpus: Corpus, c: EvalCase, scope: SearchScope = { kind: 'staff' }, canOpen: (id: string) => boolean = () => true): Promise<Candidate[]> {
  const subject = corpus.entries.find((e) => e.id === c.queryId)!;
  const result = await search({
    subject: { id: subject.id, terms: subject.terms, length: subject.length, vector: subject.vector, vectorModel: subject.vectorModel, vectorDims: subject.vectorDims },
    subjectLive: corpus.live.get(subject.id)!,
    entries: corpus.entries,
    scope,
    limit: corpus.entries.length,
    // The evaluation compares whatever model it embedded with (-small and -large in turn), so the tie is to the subject's own vector.
    thresholds: { tauWords: 0, tauMeaning: -1, ...(subject.vectorModel !== undefined ? { meaningModel: subject.vectorModel } : {}), ...(subject.vector !== undefined ? { meaningDims: subject.vector.length } : {}) },
    resolve: (id) => (canOpen(id) ? corpus.live.get(id) : undefined),
  });
  const answers = (id: string): string => Object.values(REQUESTS.find((r) => r.id === id)!.answers).join('\n');
  const mine = answers(c.queryId);
  return result.matches.map((m) => ({
    id: m.id,
    wordRatio: m.wordRatio,
    cosine: m.cosine,
    hasPhrases: m.explanation.kind === 'phrases',
    answerPhrases: sharedPhrases(mine, answers(m.id)).length > 0,
  }));
}

/** Words only when `vectors` is absent. */
export async function collect(vectors?: Vectors, cases: readonly EvalCase[] = CASES): Promise<QueryResult[]> {
  const corpus = buildCorpus(REQUESTS, vectors);
  const out: QueryResult[] = [];
  for (const c of cases) out.push({ case: c, candidates: await candidatesFor(corpus, c) });
  return out;
}
