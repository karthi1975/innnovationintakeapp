/**
 * AppFoldedAnswer: one answered question as one line (ARCH-guided-ai-intake 5.3): its short name, the answer, where
 * the answer came from, and Change. Styled like a row of `AppCheckAnswers`. It never holds an input, so nothing
 * typed can be lost by folding.
 */
import { makeStyles, tokens } from '@fluentui/react-components';
import { density, textStyle } from '../../theme/density.ts';
import { AppButton } from '../common/index.ts';

export interface AppFoldedAnswerProps {
  /** Short name of the question (its `shortLabel`, else its label). */
  name: string;
  /** The answer in words, as the check page shows it. */
  answer: string;
  /** Where the answer came from ("Suggested by AI, accepted by you"), when it is known. */
  provenance?: string | undefined;
  /** The id of the question, so a reason link or Change can find the line. */
  questionId?: string | undefined;
  onChange: () => void;
}

const useStyles = makeStyles({
  root: {
    ...textStyle.body,
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 2fr) auto',
    columnGap: density.gap.section,
    alignItems: 'center',
    minHeight: density.size.target,
  },
  name: { fontWeight: tokens.fontWeightSemibold, overflowWrap: 'anywhere' },
  answer: { minWidth: 0, display: 'flex', flexDirection: 'column' },
  // One line: a long answer is cut with an ellipsis; the whole text stays in the page for a screen reader.
  answerText: { overflowX: 'hidden', overflowY: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  provenance: { ...textStyle.small, color: tokens.colorNeutralForeground2 },
});

export function AppFoldedAnswer({ name, answer, provenance, questionId, onChange }: AppFoldedAnswerProps) {
  const styles = useStyles();
  return (
    <div className={styles.root} data-question-id={questionId} data-folded="">
      <span className={styles.name}>{name}</span>
      <span className={styles.answer}>
        <span className={styles.answerText}>{answer}</span>
        {provenance ? <span className={styles.provenance}>{provenance}</span> : null}
      </span>
      <AppButton variant="ghost" aria-label={`Change ${name}`} onClick={onChange}>
        Change
      </AppButton>
    </div>
  );
}
