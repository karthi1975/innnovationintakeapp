/**
 * AppAiTaskStatus: the four states of an AI task (DESIGN-intake-ux 3.0; AI-5, D-23): not started,
 * working, done, failed. A failure says what could not be done, the cause when known, offers "Try again"
 * and the manual path, and says nothing the person typed has changed. No state shows made-up suggestions.
 */
import { Spinner, Text, makeStyles, tokens } from '@fluentui/react-components';
import { statusTint } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { border, pad, radius } from '../common/styles.ts';
import { AppButton, AppMessageBar } from '../common/index.ts';
import { shortCause } from './failureWords.ts';
import { AppReadingLine } from '../motion/AppReadingLine.tsx';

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
  /**
   * The quiet look for the domain review desk (ARCH-evidence-desk ADR-E9): plain text for the button's row, not a bar.
   * A failure is short, white with an amber edge, in the same row. Off by default: nothing changes without it.
   */
  inline?: boolean | undefined;
}

const useStyles = makeStyles({
  actions: {
    display: 'flex',
    flexWrap: 'wrap',
    columnGap: density.gap.inline,
    rowGap: density.gap.inline,
    paddingTop: density.gap.tight,
  },
  stack: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.tight,
  },
  // Inline: text in the button's row; it wraps under the button on a narrow pane.
  plain: {
    ...textStyle.body,
    display: 'inline-flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    columnGap: density.gap.inline,
    rowGap: density.gap.tight,
    minWidth: 0,
  },
  failed: {
    ...textStyle.body,
    // One running paragraph that takes the rest of the button's row; a long cause wraps inside it, not under the button.
    display: 'block',
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: '14rem',
    minWidth: 0,
    backgroundColor: statusTint.warning.background,
    color: statusTint.warning.foreground,
    ...border(statusTint.warning.border),
    ...radius(tokens.borderRadiusMedium),
    ...pad(density.gap.tight, density.pad.rowH),
  },
  // Moment 10: the line lies on the bottom edge of the words' own line, so the row does not grow while it moves.
  reading: { position: 'absolute', left: 0, right: 0, bottom: 0, height: tokens.strokeWidthThin, width: 'auto' },
  // A button in running text takes the height of a word, so a line with it is no taller than the others.
  inlineButton: { minHeight: '0', height: 'auto', paddingTop: '0', paddingBottom: '0', verticalAlign: 'baseline' },
  failedTitle: { fontWeight: tokens.fontWeightSemibold },
});

/** "5 other questions need your answer." / "1 question needs your answer." */
function neededSentence(needed: number, other: boolean): string {
  const noun = other ? 'other question' : 'question';
  return needed === 1 ? `1 ${noun} needs your answer.` : `${needed} ${noun.replace('question', 'questions')} need your answer.`;
}

export function AppAiTaskStatus({ task, needed, onTryAgain, onManual, manualLabel = 'Answer the questions myself', inline = false }: AppAiTaskStatusProps) {
  const styles = useStyles();
  if (task.state === 'notStarted') return null;
  if (inline) {
    if (task.state === 'working') {
      return (
        <span role="status" aria-live="polite" className={styles.plain}>
          Drafting from the request. This can take a minute.
          <AppReadingLine active className={styles.reading} />
        </span>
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
                ? 'No answer could be drafted. The brief is below.'
                : 'The AI found nothing it could back with words from this request.';
      const title = needed !== undefined && needed > 0 ? `${lead} ${neededSentence(needed, task.count > 0)}` : lead;
      return (
        <span role="status" aria-live="polite" className={styles.plain}>
          {title}
        </span>
      );
    }
    return (
      <span role="alert" className={styles.failed}>
        <span className={styles.failedTitle}>Nothing was drafted.</span> <span>{shortCause(task.cause)}</span> <span>Your answers are as they were.</span>
        {onTryAgain ? (
          <>
            {' '}
            <AppButton className={styles.inlineButton} variant="ghost" onClick={onTryAgain}>
              Try again
            </AppButton>
          </>
        ) : null}
        {onManual ? (
          <>
            {' '}
            <AppButton className={styles.inlineButton} variant="ghost" onClick={onManual}>
              {manualLabel}
            </AppButton>
          </>
        ) : null}
      </span>
    );
  }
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
              ? 'No answer could be drafted. The brief is below.'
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
