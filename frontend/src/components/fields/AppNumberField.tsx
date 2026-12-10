/** number: Field frame + Input; the unit is shown after the box. Typing is kept as typed until it is a number. */
import { Input } from '@fluentui/react-components';
import type { Question } from '@intake/shared/definitions/types';
import { useState } from 'react';
import { AppFieldFrame, inputA11y } from './AppFieldFrame.tsx';
import type { FieldControlProps } from './types.ts';
import { asNumber } from './values.ts';

export const formatNumber = (q: Question, value: unknown): string => {
  const n = asNumber(value);
  if (n === undefined) return '';
  return q.constraints?.unit ? `${n} ${q.constraints.unit}` : String(n);
};

const parse = (text: string): number | undefined => {
  if (text.trim() === '') return undefined;
  const n = Number(text);
  return Number.isFinite(n) ? n : undefined;
};

export function AppNumberField({ question, value, onChange, onBlur, required, error, status, anchorId }: FieldControlProps) {
  const current = asNumber(value);
  const [text, setText] = useState(current === undefined ? '' : String(current));
  const [seen, setSeen] = useState(current);
  if (current !== seen) {
    setSeen(current);
    if (parse(text) !== current) setText(current === undefined ? '' : String(current));
  }
  const unit = question.constraints?.unit;
  return (
    <AppFieldFrame question={question} required={required} error={error} status={status} anchorId={anchorId}>
      {(a) => (
        <Input
          {...inputA11y(a)}
          type="number"
          inputMode="decimal"
          value={text}
          {...(unit ? { contentAfter: <span>{unit}</span> } : {})}
          onChange={(_, d) => {
            setText(d.value);
            onChange(parse(d.value));
          }}
          onBlur={onBlur}
        />
      )}
    </AppFieldFrame>
  );
}
