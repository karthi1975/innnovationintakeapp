/**
 * AppDecisionForm: the questions of the request's own governance view, each drawn as its type says, in the version the request is
 * pinned to. Which are drawn, and which are required, is the shared engine's answer for the choices made so far (`decisionForm.ts`).
 * It holds no choice of its own: the page owns the values, so a re-read or a window resize never loses one. Nothing is chosen for the
 * person; only the date starts as today, and can be changed.
 *
 *   <AppDecisionForm definition={definition} viewId={governanceViewId(definition)} values={values} onChange={set} today="2026-12-23" />
 *
 * While `busy` (a send is under way) the fields are read-only, but they stay the same elements.
 */
import { Text, makeStyles } from '@fluentui/react-components';
import type { AnswerValue } from '@intake/shared/definitions/types';
import { isRequired, resolveVisibility } from '@intake/shared/engine/answers/index';
import { typedDayWords } from '../common/dates.ts';
import { pad } from '../common/styles.ts';
import { AppDateField } from '../fields/AppDateField.tsx';
import { fieldEntry } from '../fields/registry.ts';
import { density, textStyle } from '../../theme/density.ts';
import { text } from '../../theme/semantic.ts';
import { shownQuestions, type DecisionDefinition, type DecisionValues } from './decisionForm.ts';

export interface AppDecisionFormProps {
  definition: DecisionDefinition;
  viewId: string;
  values: DecisionValues;
  onChange: (questionId: string, value: AnswerValue | undefined) => void;
  /** Today, year-month-day, in the person's own zone: what the date question starts as. */
  today: string;
  /** The prefilled date, while the person has not chosen one: said to have been the day the page was opened on once it is not today. */
  prefilledOn?: string | undefined;
  /** A message under a question ("Choose what was decided."). */
  errors?: Readonly<Record<string, string>> | undefined;
  busy?: boolean | undefined;
  /** A short line under a question, in plain words (what someone else saved since the page opened). */
  notes?: Readonly<Record<string, string>> | undefined;
}

const useStyles = makeStyles({
  form: {
    ...pad('0', '0'),
    margin: 0,
    minWidth: 0,
    borderTopStyle: 'none',
    borderRightStyle: 'none',
    borderBottomStyle: 'none',
    borderLeftStyle: 'none',
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.field,
  },
  field: { alignSelf: 'stretch', minWidth: 0 },
  note: {
    ...textStyle.small,
    margin: 0,
    color: text.muted,
    overflowWrap: 'anywhere',
  },
});

/** The date of the decision: it starts as today, says so in words, and keeps its format line until what was typed cannot be read (D-77). */
const DATE_QUESTION_ID = 'gov.date';
const inWords = (iso: string): string => typedDayWords(iso, { year: 'always' });

export function AppDecisionForm({ definition, viewId, values, onChange, today, prefilledOn, errors = {}, busy = false, notes = {} }: AppDecisionFormProps) {
  const styles = useStyles();
  const { answers } = resolveVisibility(definition, Object.fromEntries(Object.entries(values).filter((e): e is [string, AnswerValue] => e[1] !== undefined)));
  return (
    <fieldset className={styles.form} disabled={busy} aria-busy={busy || undefined}>
      {shownQuestions(definition, viewId, values).map((q) => {
        const required = isRequired(q, answers);
        const value = values[q.id];
        const { Control } = fieldEntry(q.type);
        return (
          <div key={q.id} className={styles.field}>
            {q.id === DATE_QUESTION_ID ? (
              <AppDateField
                question={q}
                value={value}
                onChange={(v) => onChange(q.id, v)}
                required={required}
                error={errors[q.id]}
                phiWarning={false}
                formatHint="whenUnreadable"
              />
            ) : (
              <Control question={q} value={value} onChange={(v) => onChange(q.id, v)} required={required} error={errors[q.id]} phiWarning={false} />
            )}
            {notes[q.id] !== undefined ? (
              <Text className={styles.note} role="status">
                {notes[q.id]}
              </Text>
            ) : null}
            {q.id === DATE_QUESTION_ID && typeof value === 'string' && inWords(value) !== '' ? (
              <Text className={styles.note} role="status">
                {value === today
                  ? `Today, ${inWords(today)}. Change it if the body decided on another day.`
                  : value === prefilledOn
                    ? `${inWords(value)}. This page was opened on that day. Change it if the body decided on another day.`
                    : inWords(value)}
              </Text>
            ) : null}
          </div>
        );
      })}
    </fieldset>
  );
}
