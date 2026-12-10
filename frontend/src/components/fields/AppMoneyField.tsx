/** money: Field frame + Input with a "$" before the box. Amounts are US dollars. */
import { Input } from '@fluentui/react-components';
import type { Question } from '@intake/shared/definitions/types';
import { useState } from 'react';
import { AppFieldFrame, inputA11y } from './AppFieldFrame.tsx';
import type { FieldControlProps } from './types.ts';
import { asMoney } from './values.ts';

export const formatMoney = (_q: Question, value: unknown): string => {
  const m = asMoney(value);
  return m ? `$${m.amount.toLocaleString('en-US', { maximumFractionDigits: 2 })}` : '';
};

const parse = (text: string): number | undefined => {
  const cleaned = text.replace(/[$,\s]/g, '');
  if (cleaned === '') return undefined;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : undefined;
};

export function AppMoneyField({ question, value, onChange, onBlur, required, error, status, anchorId }: FieldControlProps) {
  const current = asMoney(value)?.amount;
  const [text, setText] = useState(current === undefined ? '' : String(current));
  const [seen, setSeen] = useState(current);
  if (current !== seen) {
    setSeen(current);
    if (parse(text) !== current) setText(current === undefined ? '' : String(current));
  }
  return (
    <AppFieldFrame question={question} required={required} error={error} status={status} anchorId={anchorId}>
      {(a) => (
        <Input
          {...inputA11y(a)}
          inputMode="decimal"
          value={text}
          contentBefore={<span aria-hidden>$</span>}
          onChange={(_, d) => {
            setText(d.value);
            const amount = parse(d.value);
            onChange(amount === undefined ? undefined : { amount, currency: 'USD' });
          }}
          onBlur={onBlur}
        />
      )}
    </AppFieldFrame>
  );
}
