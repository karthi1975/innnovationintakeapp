/**
 * What the "Review what we understood" block and the check page share while AI suggests answers to routing
 * questions (ARCH-intelligent-routing 3.8 steps 4 and 6; IR-10). A routing question is one whose definition says
 * `ai.whenNotStated`: its suggestions are decided only here, one at a time (Confirm or Change), never under the
 * question and never with "Accept all". `SubmissionForm` provides the value; the block and the check page read it.
 */
import type { AnswerValue, Definition, Question, QuestionId } from '@intake/shared/definitions/types';
import { isAnswered, resolveVisibility, sameValue } from '@intake/shared/engine/answers/index';
import type { AnswerMap } from '@intake/shared/engine/answers/types';
import { createContext } from 'react';
import type { AiSuggestion } from '../../services/aiService.ts';

/** The description the suggestions are read from (the optional idea box of the IT request). */
export const REVIEW_NARRATIVE_QUESTION_ID = 'basics.ideaNarrative';

export interface RoutingReviewItem {
  question: Question;
  suggestion: AiSuggestion;
  /** pending: not decided (blocks Send). confirmed: the answer is the suggestion. changed: the answer is the person's own. */
  state: 'pending' | 'confirmed' | 'changed';
  /** The answer now (absent while pending). */
  answer: AnswerValue | undefined;
}

export interface RoutingReview {
  submissionId: string;
  items: readonly RoutingReviewItem[];
  /** Suggested answers still to confirm or change. */
  pending: number;
  /** The description typed so far. */
  narrative: string;
  /** Records "Confirm": the suggestion becomes the answer. */
  confirm: (item: RoutingReviewItem) => Promise<void>;
  /** Records "Change": the person's own answer replaces the suggestion. */
  change: (item: RoutingReviewItem, value: AnswerValue) => Promise<void>;
  /** Saves what is typed (the description is read from the saved answers); false when it could not be saved. */
  saveFirst: () => Promise<boolean>;
}

export const RoutingReviewContext = createContext<RoutingReview | null>(null);

/** The questions whose suggestions are reviewed in the block: the definition's `ai.whenNotStated` ones. Behaviour follows the definition, never the type. */
export function reviewQuestionIds(def: Pick<Definition, 'questions'>): ReadonlySet<QuestionId> {
  return new Set(def.questions.filter((q) => q.ai?.whenNotStated !== undefined).map((q) => q.id));
}

/** "Confirm or change 3 suggested answers": the reason Send waits, or undefined when nothing waits. */
export function holdReasonFor(review: Pick<RoutingReview, 'pending'> | null): string | undefined {
  if (!review || review.pending === 0) return undefined;
  return `Confirm or change ${review.pending} suggested ${review.pending === 1 ? 'answer' : 'answers'}`;
}

/**
 * The suggestions of the routing questions that are on the form now, in the definition's order, each with where it stands.
 * `open` is what the person has not decided (`useSuggestionDecisions`). An answer the person typed before the suggestion
 * came wins and is shown as theirs; it never blocks.
 */
export function reviewItems(args: {
  definition: Pick<Definition, 'questions'>;
  ids: ReadonlySet<QuestionId>;
  suggestions: readonly AiSuggestion[];
  open: ReadonlyMap<QuestionId, AiSuggestion>;
  answers: AnswerMap;
}): RoutingReviewItem[] {
  const { definition, ids, suggestions, open, answers } = args;
  const latest = new Map<QuestionId, AiSuggestion>();
  for (const s of suggestions) if (ids.has(s.questionId) && s.status !== 'rejected') latest.set(s.questionId, s);
  const { visible } = resolveVisibility(definition, answers);
  const items: RoutingReviewItem[] = [];
  for (const q of definition.questions) {
    const s = open.get(q.id) ?? latest.get(q.id);
    if (!s || !ids.has(q.id) || !visible.has(q.id)) continue;
    const pending = open.has(q.id);
    const answer = answers[q.id];
    if (!pending && !isAnswered(answer)) continue;
    items.push({ question: q, suggestion: s, state: pending ? 'pending' : sameValue(answer, s.value) ? 'confirmed' : 'changed', answer: pending ? undefined : answer });
  }
  return items;
}
