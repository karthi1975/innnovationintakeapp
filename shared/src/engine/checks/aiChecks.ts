// C2 Check before Send, the AI layer (ARCH-ai-assistance 2.2, IR-A16). Pure helpers shared by the server and the browser.
//
// An AI check is a stored suggestion, not a verdict: the model read the requester's own description and found a quote that
// supports an answer which would ADD a domain, while the requester answered an option that removes one (D-74: the AI points only
// toward adding). It is tied to a hash of the description answers it read; when those answers change it is not shown and does
// not count. The word layer wins: a question the words already raised is never raised again by the AI. At most 3 are shown.
import type { AnswerValue, Definition, OptionId, QuestionId } from '../../definitions/types.ts';
import { effectiveAnswers } from '../answers/effective.ts';
import { answerChecks, answerOptionId, descriptionTexts, MAX_ANSWER_CHECKS, removingOptions, type AnswerCheck } from './answerChecks.ts';

export type CheckRaisedBy = 'words' | 'ai';

/** What the AI layer stores for one check. The wording shown to the requester is a fixed template; only these values vary. */
export interface AiCheckItem {
  readonly questionId: QuestionId;
  /** The requester's answer when the AI read it (an option id, e.g. 'no'). */
  readonly answer: OptionId;
  /** The answer the description supports, which adds a domain (an option id, e.g. 'yes'). */
  readonly suggested: OptionId;
  /** Words copied from the requester's own text, verified word for word before it was stored. */
  readonly quote: string;
  /** The text question the quote comes from. */
  readonly sourceQuestionId: QuestionId;
  /** `descriptionHash` of the answers the AI read. */
  readonly descriptionHash: string;
}

/** A check as the page shows it: the word-layer fields, plus who found it. */
export interface PresentedCheck extends AnswerCheck {
  readonly raisedBy: CheckRaisedBy;
}

/** The stable identity of an AI check in `keptChecks` (where a word check carries its cue phrase): one AI check per question. */
export const aiCheckPhrase = (questionId: QuestionId): string => `ai:${questionId}`;

export const isAiCheckPhrase = (phrase: string): boolean => phrase.startsWith('ai:');

/** cyrb53: a small, fast 53-bit string hash. Not for secrecy; it only says whether the text the AI read is still the text on the page. */
function cyrb53(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}

/** A hash of the requester's description answers (the text answers the checks read): changes when any of them changes. */
export function descriptionHash(def: Pick<Definition, 'questions'>, answers: Readonly<Record<string, AnswerValue | undefined>>): string {
  return cyrb53(JSON.stringify(descriptionTexts(def, answers).map((t) => [t.questionId, t.text])));
}

/** An AI check still stands: same description, and the requester's answer is still the one it challenged. */
export function validAiChecks(
  def: Pick<Definition, 'questions'>,
  answers: Readonly<Record<string, AnswerValue | undefined>>,
  items: readonly AiCheckItem[],
): AiCheckItem[] {
  if (items.length === 0) return [];
  const clean: Record<string, AnswerValue> = {};
  for (const [k, v] of Object.entries(answers)) if (v !== undefined && v !== null) clean[k] = v;
  const effective = effectiveAnswers(def, clean);
  const hash = descriptionHash(def, answers);
  const seen = new Set<string>();
  return items.filter((item) => {
    if (item.descriptionHash !== hash || seen.has(item.questionId)) return false;
    const q = def.questions.find((x) => x.id === item.questionId);
    if (!q) return false;
    const now = answerOptionId(q, effective[q.id]);
    const removing = removingOptions(q);
    // The answer must still be the one challenged, a domain-removing one, and the suggestion must add a domain (never remove one).
    if (now === undefined || now !== item.answer || !removing.includes(now) || removing.includes(item.suggested) || item.suggested === now || item.suggested === 'unsure') return false;
    seen.add(item.questionId);
    return true;
  });
}

function fromAi(item: AiCheckItem): PresentedCheck {
  return {
    questionId: item.questionId,
    answer: item.answer,
    suggested: item.suggested,
    phrase: aiCheckPhrase(item.questionId),
    quote: item.quote,
    sourceQuestionId: item.sourceQuestionId,
    negatedNearby: false,
    raisedBy: 'ai',
  };
}

/**
 * The checks the requester must answer before Send: the word checks first, then valid AI checks for other questions, at most 3 in all.
 * The server and the browser both call this, so what the page shows is what the server holds Send to.
 */
export function presentChecks(
  def: Pick<Definition, 'questions'>,
  answers: Readonly<Record<string, AnswerValue | undefined>>,
  aiItems: readonly AiCheckItem[] = [],
): PresentedCheck[] {
  const words = answerChecks(def, answers).map((c): PresentedCheck => ({ ...c, raisedBy: 'words' }));
  const taken = new Set(words.map((c) => c.questionId));
  const ai = validAiChecks(def, answers, aiItems).filter((i) => !taken.has(i.questionId)).map(fromAi);
  return [...words, ...ai].slice(0, MAX_ANSWER_CHECKS);
}
