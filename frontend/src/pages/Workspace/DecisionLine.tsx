/** DecisionLine: once governance has decided, the outcome stands on the page in one line ("Decision: Approved, by EAC.") instead of in a closed fold. */
import { makeStyles } from '@fluentui/react-components';
import type { AnswerValue, Question } from '@intake/shared/definitions/types';
import { formatAnswer } from '../../components/fields/registry.ts';
import { textStyle } from '../../theme/density.ts';

const useStyles = makeStyles({ line: { ...textStyle.heading, margin: 0 } });

export function DecisionLine({ questions, answers }: { questions: readonly Question[]; answers: Record<string, AnswerValue | undefined> }) {
  const styles = useStyles();
  const outcome = questions.find((q) => q.decisionOutcome === true);
  const value = outcome ? answers[outcome.id] : undefined;
  if (!outcome || value === undefined || value === null || value === '') return null;
  const body = questions.find((q) => q.id === 'gov.body');
  const bodyValue = body ? answers[body.id] : undefined;
  const by = body && bodyValue ? `, by ${formatAnswer(body, bodyValue)}` : '';
  return <p className={styles.line}>{`Decision: ${formatAnswer(outcome, value)}${by}.`}</p>;
}
