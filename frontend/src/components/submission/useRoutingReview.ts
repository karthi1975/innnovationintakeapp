/**
 * useRoutingReview: the routing questions whose AI suggestions are decided in one block (IR-10), as `RoutingReviewContext` takes them, and what
 * is left for the questions themselves: how many suggestions wait under a question, and the meta without the "Suggested by AI" note there.
 */
import type { QuestionId } from '@intake/shared/definitions/types';
import type { useAutosave } from '../../hooks/useAutosave.ts';
import type { AiSuggestion } from '../../services/aiService.ts';
import type { FormDefinition } from '../renderer/types.ts';
import { reviewItems, REVIEW_NARRATIVE_QUESTION_ID, type RoutingReview } from '../routing/RoutingReviewContext.ts';
import type { useSuggestionDecisions } from './useSuggestionDecisions.ts';

export interface RoutingReviewOptions {
  submissionId: string;
  definition: FormDefinition;
  ids: ReadonlySet<QuestionId> | undefined;
  suggestions: readonly AiSuggestion[];
  auto: Pick<ReturnType<typeof useAutosave>, 'answers' | 'change' | 'flush'>;
  decisions: ReturnType<typeof useSuggestionDecisions>;
}

export function useRoutingReview({ submissionId, definition, ids, suggestions, auto, decisions }: RoutingReviewOptions) {
  if (ids === undefined || ids.size === 0) return { review: null, pending: decisions.open.size, total: decisions.total, meta: decisions.meta };
  const items = reviewItems({ definition, ids, suggestions, open: decisions.open, answers: auto.answers });
  const narrative = auto.answers[REVIEW_NARRATIVE_QUESTION_ID];
  const review: RoutingReview = {
    submissionId,
    items,
    pending: items.filter((i) => i.state === 'pending').length,
    narrative: typeof narrative === 'string' ? narrative : '',
    confirm: (item) => decisions.decide(item.suggestion, 'accept'),
    change: async (item, value) => {
      if (item.state === 'pending') await decisions.decide(item.suggestion, 'edit');
      auto.change(item.question.id, value);
    },
    saveFirst: () => auto.flush(),
  };
  // The routing questions are counted in their own block, and carry no "Suggested by AI, not saved" note under the question.
  const meta = Object.fromEntries(
    Object.entries(decisions.meta).map(([id, m]) => {
      if (!m || !ids.has(id)) return [id, m];
      const { suggestion: _suggestion, ...rest } = m;
      void _suggestion;
      return [id, rest];
    }),
  );
  return { review, pending: [...decisions.open.keys()].filter((id) => !ids.has(id)).length, total: decisions.total - items.length, meta };
}
