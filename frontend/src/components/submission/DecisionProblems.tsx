/** DecisionProblems: what a decision on an AI suggestion has to say: that it could not be recorded, or that it would replace an answer (AI-2). */
import { AppButton, AppMessageBar } from '../common/index.ts';
import type { useSuggestionDecisions } from './useSuggestionDecisions.ts';

export function DecisionProblems({ decisions }: { decisions: Pick<ReturnType<typeof useSuggestionDecisions>, 'problem' | 'overwrite' | 'confirmOverwrite' | 'dismissOverwrite'> }) {
  return (
    <>
      {decisions.problem ? <AppMessageBar intent="warning" title={decisions.problem} /> : null}
      {decisions.overwrite ? (
        <AppMessageBar intent="warning" title="Replace your answer with the suggestion?">
          You already answered this question. The suggestion is used only if you agree.{' '}
          <AppButton variant="secondary" onClick={() => void decisions.confirmOverwrite()}>
            Replace my answer
          </AppButton>{' '}
          <AppButton variant="ghost" onClick={decisions.dismissOverwrite}>
            Keep my answer
          </AppButton>
        </AppMessageBar>
      ) : null}
    </>
  );
}
