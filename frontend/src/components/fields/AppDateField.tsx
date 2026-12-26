/** date: Field frame + DatePicker. Typed entry is always allowed; the answer is an ISO date (year-month-day). */
import { typedDayWords } from '../common/dates.ts';
import { makeStyles, tokens } from '@fluentui/react-components';
import { DatePicker } from '@fluentui/react-datepicker-compat';
import { useRef, useState, type KeyboardEvent } from 'react';
import type { Question } from '@intake/shared/definitions/types';
import { AppFieldFrame, inputA11y } from './AppFieldFrame.tsx';
import type { FieldControlProps } from './types.ts';
import { asText } from './values.ts';

/** A date typed as a date, read as words wherever it is shown as an answer ("December 24, 2026"), the same as everywhere else. What is not a date stays as it was typed. */
export const formatDate = (_q: Question, value: unknown): string => typedDayWords(asText(value), { year: 'always' }) || asText(value);

const pad = (n: number): string => String(n).padStart(2, '0');
/** The calendar day of a date in the person's own time zone, year-month-day (the same rule the date field saves with). */
export const toIso = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** A saved year-month-day as a local date; null when it is not one. */
export const fromIso = (s: string): Date | null => {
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
  unreadable: {
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorPaletteRedForeground1,
  },
});

export const DATE_FORMAT_HINT = 'Type the date as year-month-day, for example 2026-03-31, or choose it from the calendar.';

export interface AppDateFieldProps extends FieldControlProps {
  /**
   * `always` (default): the format line is shown under the field. `whenUnreadable`: for a page that already says something about
   * the date under the field, the format line shows only after what was typed cannot be read as a date.
   */
  formatHint?: 'always' | 'whenUnreadable';
}

export function AppDateField({ question, value, onChange, onBlur, required, error, status, anchorId, formatHint = 'always' }: AppDateFieldProps) {
  const styles = useStyles();
  const [unreadable, setUnreadable] = useState(false);
  const text = asText(value);
  // Enter on a typed date keeps the date and leaves the calendar closed: the calendar is a modal dialog that moves
  // focus into itself and hides the rest of the page from a screen reader, which a person who only meant "done" does not expect.
  const [open, setOpen] = useState(false);
  const skipOpen = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  /**
   * The calendar traps focus while it is open. When it closes (Escape, or a day was chosen) the browser leaves focus on the page itself,
   * so a person using the keyboard lost their place and the focus library's hidden tab stops were left switched on (axe: aria-hidden-focus).
   * Put the cursor back in the date field, but only when focus was lost: a press on another control keeps the focus it took.
   */
  const keepPlace = (): void => {
    setTimeout(() => {
      const active = document.activeElement;
      if (active === null || active === document.body) input.current?.focus();
    }, 0);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    skipOpen.current = e.key === 'Enter' && !open && parseTyped(e.currentTarget.value) !== null;
    // The flag belongs to this one key press: if the picker does not ask to open during it, it is dropped on the next tick.
    if (skipOpen.current) setTimeout(() => { skipOpen.current = false; }, 0);
  };
  return (
    <AppFieldFrame question={question} required={required} error={error} status={status} anchorId={anchorId}>
      {(a) => (
        <>
          <DatePicker
            {...inputA11y({
              ...a,
              describedBy: `${a.describedBy} ${a.extraId}`,
            })}
            // The compat DatePicker types its ref as `never`; it is the text input.
            ref={input as never}
            allowTextInput
            open={open}
            onOpenChange={(next: boolean) => {
              if (next && skipOpen.current) {
                skipOpen.current = false;
                return;
              }
              // While the answer may only be read the calendar stays closed: nothing in it could be chosen.
              if (next && a.readOnly) return;
              setOpen(next);
              if (!next) keepPlace();
            }}
            onKeyDown={onKeyDown}
            placeholder="2026-03-31"
            value={text ? fromIso(text) : null}
            formatDate={(d) => (d ? toIso(d) : '')}
            parseDateFromString={parseTyped}
            onSelectDate={(d) => {
              setUnreadable(false);
              onChange(d ? toIso(d) : undefined);
            }}
            onValidationResult={(r) => setUnreadable(r.error === 'invalid-input')}
            onBlur={onBlur}
          />
          {formatHint === 'always' ? (
            <div id={a.extraId} className={styles.hint}>
              {DATE_FORMAT_HINT}
            </div>
          ) : (
            <div id={a.extraId} className={styles.unreadable} role={unreadable ? 'alert' : undefined}>
              {unreadable ? `That is not a date we can read. ${DATE_FORMAT_HINT}` : null}
            </div>
          )}
        </>
      )}
    </AppFieldFrame>
  );
}
