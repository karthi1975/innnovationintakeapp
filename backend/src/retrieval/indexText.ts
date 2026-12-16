// What is indexed for a request, and how it becomes terms (ARCH-ai-assistance §2.0.1 and §2.0.3). Pure.
import type { AnswerValue, Definition, RetrievalCorpusConfig } from '@intake/shared/definitions/types';
import { effectiveAnswers } from '@intake/shared/engine/answers/index';
import { formatAnswerText } from '@intake/shared/engine/doors/index';
import { tokenize } from '@intake/shared/engine/text/index';
import { MAX_SOURCE_LENGTH, mayReachModel } from '../ai/sourceText.ts';

/** Terms kept per entry (ARCH §2.0.4). */
export const MAX_TERMS = 400;

/** The question whose answer counts twice in word ranking (ARCH §2.0.1: "the title counts twice"). */
export const TITLE_QUESTION_ID = 'basics.title';

const TEXT_TYPES: readonly string[] = ['shortText', 'longText'];

export interface IndexedText {
  /**
   * The answers only, one line per answered indexed question, cut at MAX_SOURCE_LENGTH (whole lines). Question labels are never
   * part of it: they are the same in every request, so they carry no signal and would make unrelated requests share phrases.
   */
  text: string;
  /** The title answer alone ('' when absent). Counted a second time by `termCounts`. */
  title: string;
}

/**
 * The text of a request that may be indexed for `corpus`: only the corpus's `questionIds`, only text questions that pass
 * `mayReachModel` (never sponsor, person or `aiExcluded`), only visible questions, never door-scoped ones. Order: the corpus's
 * `questionIds`. A corpus that is not a requests corpus yields nothing.
 */
export function indexText(
  def: Pick<Definition, 'questions'>,
  corpus: Pick<RetrievalCorpusConfig, 'kind' | 'questionIds'>,
  answers: Readonly<Record<string, AnswerValue | undefined>>,
  titleQuestionId: string = TITLE_QUESTION_ID,
): IndexedText {
  if (corpus.kind !== 'requests') return { text: '', title: '' };
  const effective = effectiveAnswers(def, answers);
  const byId = new Map(def.questions.map((q) => [q.id, q]));
  const lines: string[] = [];
  const seen = new Set<string>();
  let size = 0;
  let title = '';
  for (const id of corpus.questionIds ?? []) {
    const q = byId.get(id);
    if (!q || seen.has(id) || q.scope === 'door' || !TEXT_TYPES.includes(q.type) || !mayReachModel(q)) continue;
    seen.add(id);
    const answer = formatAnswerText(q, effective[id]);
    if (answer === '') continue;
    const line = answer;
    if (size + line.length + 1 > MAX_SOURCE_LENGTH) break;
    lines.push(line);
    size += line.length + 1;
    if (id === titleQuestionId) title = answer;
  }
  return { text: lines.join('\n'), title };
}

export interface TermCounts {
  terms: Record<string, number>;
  /** Token count of the indexed text including the second count of the title (BM25 length). */
  length: number;
}

/** Term counts of the indexed text, the title counted twice, capped at MAX_TERMS (highest counts kept, ties by term). */
export function termCounts(indexed: IndexedText): TermCounts {
  const tokens = [...tokenize(indexed.text), ...tokenize(indexed.title)];
  const counts = new Map<string, number>();
  for (const t of tokens) counts.set(t, (counts.get(t) ?? 0) + 1);
  const kept = [...counts].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, MAX_TERMS);
  return { terms: Object.fromEntries(kept), length: tokens.length };
}
