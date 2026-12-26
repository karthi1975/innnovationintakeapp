/** SuggestionSlot: the AI suggestion under its question, with the person's three choices. It never writes an answer without one (AI-1, AI-2). */
import type { Question } from '@intake/shared/definitions/types';
import type { AiSuggestion } from '../../services/aiService.ts';
import { AppSectionBoundary } from '../common/index.ts';
import { formatAnswer } from '../fields/registry.ts';
import { AppAiSuggestionCard } from './AppAiSuggestionCard.tsx';
import type { useSuggestionDecisions } from './useSuggestionDecisions.ts';

export function SuggestionSlot({ question, suggestion, decide }: { question: Question; suggestion: AiSuggestion; decide: ReturnType<typeof useSuggestionDecisions>['decide'] }) {
  return (
    <AppSectionBoundary what="The suggestion">
      <AppAiSuggestionCard
        questionLabel={question.label}
        text={formatAnswer(question, suggestion.value)}
        quote={suggestion.quote}
        onUse={() => void decide(suggestion, 'accept')}
        onEdit={() => void decide(suggestion, 'edit')}
        onReject={() => void decide(suggestion, 'reject')}
      />
    </AppSectionBoundary>
  );
}
