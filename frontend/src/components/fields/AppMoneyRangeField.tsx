/** moneyRange: Field frame + two "$" boxes, low and high, in one group. Amounts are US dollars. */
import { Input, Label, makeStyles } from '@fluentui/react-components';
import type { Question } from '@intake/shared/definitions/types';
import { useState } from 'react';
import { density } from '../../theme/density.ts';
import { AppFieldFrame, groupA11y } from './AppFieldFrame.tsx';
import type { FieldControlProps } from './types.ts';
import { asMoneyRange } from './values.ts';

const dollars = (n: number): string => `$${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;

export const formatMoneyRange = (_q: Question, value: unknown): string => {
  const r = asMoneyRange(value);
  return r ? `${dollars(r.low)} – ${dollars(r.high)}` : '';
};

const parse = (text: string): number | undefined => {
  const cleaned = text.replace(/[$,\s]/g, '');
  if (cleaned === '') return undefined;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : undefined;
};

const useStyles = makeStyles({
  row: { display: 'flex', flexWrap: 'wrap', columnGap: density.gap.section, rowGap: density.gap.field },
  part: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight },
});

export function AppMoneyRangeField({ question, value, onChange, onBlur, required, error, status, anchorId }: FieldControlProps) {
  const styles = useStyles();
  const current = asMoneyRange(value);
  const [low, setLow] = useState(current === undefined ? '' : String(current.low));
  const [high, setHigh] = useState(current === undefined ? '' : String(current.high));
  const [seen, setSeen] = useState(current);
  if (current?.low !== seen?.low || current?.high !== seen?.high) {
    setSeen(current);
    if (parse(low) !== current?.low) setLow(current === undefined ? '' : String(current.low));
    if (parse(high) !== current?.high) setHigh(current === undefined ? '' : String(current.high));
  }
  const emit = (l: string, h: string): void => {
    const a = parse(l);
    const b = parse(h);
    onChange(a === undefined || b === undefined ? undefined : { low: a, high: b, currency: 'USD' });
  };
  return (
    <AppFieldFrame question={question} required={required} error={error} status={status} anchorId={anchorId} grouped>
      {(a) => (
        <div role="group" {...groupA11y(a)} className={styles.row}>
          <div className={styles.part}>
            <Label htmlFor={`${a.id}-low`}>Low (US dollars)</Label>
            <Input
              id={`${a.id}-low`}
              inputMode="decimal"
              readOnly={a.readOnly || undefined}
              value={low}
              aria-invalid={a.invalid || undefined}
              contentBefore={<span aria-hidden>$</span>}
              onChange={(_, d) => {
                setLow(d.value);
                emit(d.value, high);
              }}
              onBlur={onBlur}
            />
          </div>
          <div className={styles.part}>
            <Label htmlFor={`${a.id}-high`}>High (US dollars)</Label>
            <Input
              id={`${a.id}-high`}
              inputMode="decimal"
              readOnly={a.readOnly || undefined}
              value={high}
              aria-invalid={a.invalid || undefined}
              contentBefore={<span aria-hidden>$</span>}
              onChange={(_, d) => {
                setHigh(d.value);
                emit(low, d.value);
              }}
              onBlur={onBlur}
            />
          </div>
        </div>
      )}
    </AppFieldFrame>
  );
}
