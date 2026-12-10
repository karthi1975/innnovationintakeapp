/** A read-only list of answers (label and value): what the submitter said, or the answers of a stage nobody edits now. */
import { makeStyles } from '@fluentui/react-components';
import type { AnswerValue, Question } from '@intake/shared/definitions/types';
import { isAnswered } from '@intake/shared/engine/answers/index';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { formatAnswer } from '../fields/registry.ts';

export interface AppAnswerListProps {
  questions: readonly Question[];
  answers: Readonly<Record<string, AnswerValue | undefined>>;
  /** Shown when no question has an answer. */
  empty?: string;
}

const useStyles = makeStyles({
  list: { margin: 0, display: 'flex', flexDirection: 'column', rowGap: density.gap.inline },
  term: { ...textStyle.small, color: brand.slateGray },
  value: { margin: 0, ...textStyle.body, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxWidth: density.width.measure },
  muted: { color: brand.slateGray, ...textStyle.body },
});

export function AppAnswerList({ questions, answers, empty = 'Nothing has been answered.' }: AppAnswerListProps) {
  const styles = useStyles();
  const rows = questions.filter((q) => isAnswered(answers[q.id]));
  if (rows.length === 0) return <span className={styles.muted}>{empty}</span>;
  return (
    <dl className={styles.list}>
      {rows.map((q) => (
        <div key={q.id}>
          <dt className={styles.term}>{q.label}</dt>
          <dd className={styles.value}>{formatAnswer(q, answers[q.id] as AnswerValue)}</dd>
        </div>
      ))}
    </dl>
  );
}
