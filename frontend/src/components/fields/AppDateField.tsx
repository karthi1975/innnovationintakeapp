/** date: Field frame + DatePicker. Typed entry is always allowed; the answer is an ISO date (year-month-day). */
import { makeStyles, tokens } from '@fluentui/react-components';
import { DatePicker } from '@fluentui/react-datepicker-compat';
import type { Question } from '@intake/shared/definitions/types';
import { AppFieldFrame, inputA11y } from './AppFieldFrame.tsx';
import type { FieldControlProps } from './types.ts';
import { asText } from './values.ts';

export const formatDate = (_q: Question, value: unknown): string => asText(value);

const pad = (n: number): string => String(n).padStart(2, '0');
const toIso = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromIso = (s: string): Date | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
};
/** Accepts 2026-03-31 and 3/31/2026. */
const parseTyped = (text: string): Date | null => {
  const iso = fromIso(text.trim());
  if (iso) return iso;
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text.trim());
  if (!us) return null;
  const d = new Date(Number(us[3]), Number(us[1]) - 1, Number(us[2]));
  return Number.isNaN(d.getTime()) ? null : d;
};

const useStyles = makeStyles({
  hint: {
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground2,
  },
});

export function AppDateField({ question, value, onChange, onBlur, required, error, status, anchorId }: FieldControlProps) {
  const styles = useStyles();
  const text = asText(value);
  return (
    <AppFieldFrame question={question} required={required} error={error} status={status} anchorId={anchorId}>
      {(a) => (
        <>
          <DatePicker
            {...inputA11y({
              ...a,
              describedBy: `${a.describedBy} ${a.extraId}`,
            })}
            allowTextInput
            placeholder="2026-03-31"
            value={text ? fromIso(text) : null}
            formatDate={(d) => (d ? toIso(d) : '')}
            parseDateFromString={parseTyped}
            onSelectDate={(d) => onChange(d ? toIso(d) : undefined)}
            onBlur={onBlur}
          />
          <div id={a.extraId} className={styles.hint}>
            Type the date as year-month-day, for example 2026-03-31, or choose it from the calendar.
          </div>
        </>
      )}
    </AppFieldFrame>
  );
}
