/**
 * AppRevealNotice: the polite live region for Dyn-1 and Dyn-2 (D-54). It says, in words, which question was
 * added by the last answer and, when an answer is changed so a question goes away, that the question's answer
 * will not be sent. The region stays mounted so a screen reader announces the change without moving focus.
 */
import { makeStyles } from '@fluentui/react-components';
import { density, textStyle } from '../../theme/density.ts';

export interface AppRevealNoticeProps {
  /** Labels of questions the last answer revealed. */
  added: readonly string[];
  /** Labels of hidden questions whose answers are kept. */
  kept: readonly string[];
}

const useStyles = makeStyles({
  root: { ...textStyle.body, display: 'flex', flexDirection: 'column', rowGap: density.gap.tight },
  line: { margin: 0 },
});

export function AppRevealNotice({ added, kept }: AppRevealNoticeProps) {
  const styles = useStyles();
  return (
    <div role="status" aria-live="polite" className={styles.root}>
      {added.length > 0 ? (
        <p className={styles.line}>
          {added.length === 1 ? `One more question was added: ${added[0]}` : `${added.length} more questions were added: ${added.join('; ')}`}
        </p>
      ) : null}
      {kept.length > 0 ? (
        <p className={styles.line}>
          {kept.length === 1
            ? `Your answer to "${kept[0]}" is kept but will not be sent. It comes back if you change your answer back.`
            : `Your answers to ${kept.length} questions are kept but will not be sent. They come back if you change your answer back.`}
        </p>
      ) : null}
    </div>
  );
}
