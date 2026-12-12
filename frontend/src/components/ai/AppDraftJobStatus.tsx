/**
 * AppDraftJobStatus: where a draft the AI is preparing stands, in words. While it works, a polite status says so;
 * when it fails (or the AI cannot be reached) an alert says why and offers "Try again". The page around it stays as
 * it was (AI-5, D-23).
 */
import { AppButton, AppMessageBar } from '../common/index.ts';
import type { DraftJobState } from '../../hooks/queries/useAiStaff.ts';

export interface AppDraftJobStatusProps {
  state: DraftJobState;
  /** What is being prepared, for example "a score". */
  what: string;
  onRetry: () => void;
}

export function AppDraftJobStatus({ state, what, onRetry }: AppDraftJobStatusProps) {
  return (
    <>
      <div role="status" aria-live="polite">
        {state.kind === 'working' ? <span>{`Preparing a draft of ${what}. This can take a minute. You can keep working.`}</span> : null}
      </div>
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
