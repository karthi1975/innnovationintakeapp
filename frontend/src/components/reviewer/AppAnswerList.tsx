/** A read-only list of answers (label and value): what the submitter said, or the answers of a stage nobody edits now. */
import { makeStyles } from '@fluentui/react-components';
import type { AnswerValue, Question } from '@intake/shared/definitions/types';
import { isAnswered } from '@intake/shared/engine/answers/index';
import type { QuoteRange } from '@intake/shared/engine/text/index';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppMarkedText } from '../evidence/AppMarkedText.tsx';
import { formatAnswer } from '../fields/registry.ts';

export interface AppAnswerListProps {
  questions: readonly Question[];
  answers: Readonly<Record<string, AnswerValue | undefined>>;
  /** Shown when no question has an answer. */
  empty?: string;
  /**
   * Opt in (ARCH-evidence-desk, the request reader). Absent: the list is drawn exactly as it always was. Given (even as `null`): each
   * answer carries `data-question-id`, and the named answer has its words marked. `text` is the text `range` was found in; it is marked
   * only when it is the text drawn here, so a mark can never sit on other words.
   */
  /** Opt in: name each answer by the question's `shortLabel` (the full question where it has none). Absent: the full question, as always. */
  short?: boolean | undefined;
  marked?: { questionId: string; text: string; range: QuoteRange | 'whole' } | null | undefined;
}

const useStyles = makeStyles({
  list: { margin: 0, display: 'flex', flexDirection: 'column', rowGap: density.gap.inline },
  term: { ...textStyle.small, color: brand.slateGray },
  value: { margin: 0, ...textStyle.body, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxWidth: density.width.measure },
  muted: { color: brand.slateGray, ...textStyle.body },
});

export function AppAnswerList({ questions, answers, empty = 'Nothing has been answered.', marked, short }: AppAnswerListProps) {
  const styles = useStyles();
  const rows = questions.filter((q) => isAnswered(answers[q.id]));
  if (rows.length === 0) return <span className={styles.muted}>{empty}</span>;
  return (
    <dl className={styles.list}>
      {rows.map((q) => {
        const text = formatAnswer(q, answers[q.id] as AnswerValue);
        return (
          <div key={q.id} {...(marked === undefined ? {} : { 'data-question-id': q.id })}>
            <dt className={styles.term}>{short === true ? (q.shortLabel ?? q.label) : q.label}</dt>
            <dd className={styles.value}>
              {marked === undefined ? text : <AppMarkedText text={text} range={marked !== null && marked.questionId === q.id && marked.text === text ? marked.range : null} on />}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
