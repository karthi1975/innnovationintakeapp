/**
 * AppAiTaskStatus: the four states of an AI task (DESIGN-intake-ux 3.0; AI-5, D-23): not started,
 * working, done, failed. A failure says what could not be done, the cause when known, offers "Try again"
 * and the manual path, and says nothing the person typed has changed. No state shows made-up suggestions.
 */
import { Spinner, Text, makeStyles } from '@fluentui/react-components';
import { density } from '../../theme/density.ts';
import { AppButton, AppMessageBar } from '../common/index.ts';

export type AppAiTaskState =
  | { state: 'notStarted' }
  | { state: 'working' }
  /**
   * `count` still to check; `found` how many the AI produced in all (decided ones included). `extras`, a domain page only: how many
   * brief points and comparisons the same run produced (they are never answers); it changes what "no answers" says.
   */
  | { state: 'done'; count: number; found?: number; extras?: number }
  | { state: 'failed'; cause: string };

export interface AppAiTaskStatusProps {
  task: AppAiTaskState;
  /** Questions still needing the person's own answer; when given, the finished message adds how many. */
  needed?: number | undefined;
  onTryAgain?: (() => void) | undefined;
  onManual?: (() => void) | undefined;
  manualLabel?: string | undefined;
}

const useStyles = makeStyles({
  actions: { display: 'flex', flexWrap: 'wrap', columnGap: density.gap.inline, rowGap: density.gap.inline, paddingTop: density.gap.tight },
  stack: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight },
});

/** "5 other questions need your answer." / "1 question needs your answer." */
function neededSentence(needed: number, other: boolean): string {
  const noun = other ? 'other question' : 'question';
  return needed === 1 ? `1 ${noun} needs your answer.` : `${needed} ${noun.replace('question', 'questions')} need your answer.`;
}

export function AppAiTaskStatus({ task, needed, onTryAgain, onManual, manualLabel = 'Answer the questions myself' }: AppAiTaskStatusProps) {
  const styles = useStyles();
  if (task.state === 'notStarted') return null;
  if (task.state === 'working') {
    return (
      <div role="status" aria-live="polite">
        <Spinner size="small" labelPosition="after" label="Working… reading your description. This can take a minute." />
      </div>
    );
  }
  if (task.state === 'done') {
    const lead =
      task.count > 0
        ? `${task.count} ${task.count === 1 ? 'suggestion is' : 'suggestions are'} ready to check.`
        : (task.found ?? 0) > 0
          ? 'All suggestions checked.'
          : task.extras === undefined
            ? 'There was nothing to suggest.'
            : task.extras > 0
              ? "No answer could be drafted from the request's own words. The brief above is from the same run."
              : 'The AI found nothing it could back with words from this request.';
    const title = needed !== undefined && needed > 0 ? `${lead} ${neededSentence(needed, task.count > 0)}` : lead;
    return (
      <div role="status" aria-live="polite">
        <AppMessageBar intent="success" title={title} />
      </div>
    );
  }
  return (
    <div role="alert">
      <AppMessageBar intent="warning" title="Suggestions could not be produced.">
        <div className={styles.stack}>
          <Text>{task.cause}</Text>
          <Text>Nothing you typed has changed. You can try again, or answer the questions yourself.</Text>
          <div className={styles.actions}>
            {onTryAgain ? (
              <AppButton variant="secondary" onClick={onTryAgain}>
                Try again
              </AppButton>
            ) : null}
            {onManual ? (
              <AppButton variant="secondary" onClick={onManual}>
                {manualLabel}
              </AppButton>
            ) : null}
          </div>
        </div>
      </AppMessageBar>
    </div>
  );
}
