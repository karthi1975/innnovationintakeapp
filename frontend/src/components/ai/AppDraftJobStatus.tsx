/**
 * AppDraftJobStatus: where a draft the AI is preparing stands, in words. While it works, a polite status says so;
 * when it ends with nothing usable or fails (or the AI cannot be reached) an alert says why and offers "Try again". The page around it stays as
 * it was (AI-5, D-23).
 */
import { Spinner } from '@fluentui/react-components';
import { AppButton, AppMessageBar } from '../common/index.ts';
import type { DraftJobState } from '../../hooks/queries/useAiStaff.ts';

export interface AppDraftJobStatusProps {
  state: DraftJobState;
  /** What is being prepared, for example "a score". */
  what: string;
  onRetry: () => void;
  /** What to say when the job finished but made nothing usable, for example "The AI could not produce a score from this request." */
  none: string;
}

export function AppDraftJobStatus({ state, what, onRetry, none }: AppDraftJobStatusProps) {
  return (
    <>
      <div role="status" aria-live="polite">
        {state.kind === 'working' ? <Spinner size="tiny" labelPosition="after" label={`Preparing a draft of ${what}. This can take a minute. You can keep working.`} /> : null}
      </div>
      {state.kind === 'empty' ? (
        <div role="alert">
          <AppMessageBar intent="warning" title="No draft was made.">
            {none} Nothing was changed. You can try again, or carry on without it.{' '}
            <AppButton variant="secondary" onClick={onRetry}>
              Try again
            </AppButton>
          </AppMessageBar>
        </div>
      ) : null}
      {state.kind === 'failed' ? (
        <div role="alert">
          <AppMessageBar intent="warning" title="The draft could not be made.">
            {state.cause}{' '}
            <AppButton variant="secondary" onClick={onRetry}>
              Try again
            </AppButton>
          </AppMessageBar>
        </div>
      ) : null}
    </>
  );
}
