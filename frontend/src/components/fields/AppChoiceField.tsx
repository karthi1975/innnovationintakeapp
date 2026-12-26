/** singleChoice: always radios, never a dropdown. The answer is the option id. */
import { Radio, RadioGroup } from '@fluentui/react-components';
import type { Question } from '@intake/shared/definitions/types';
import { AppFieldFrame, radiosA11y } from './AppFieldFrame.tsx';
import type { FieldControlProps } from './types.ts';
import { asText } from './values.ts';

export const formatChoice = (q: Question, value: unknown): string => {
  const id = asText(value);
  return q.options?.find((o) => o.id === id)?.label ?? id;
};

export function AppChoiceField({ question, value, onChange, onBlur, required, error, status, anchorId }: FieldControlProps) {
  const selected = asText(value);
  return (
    <AppFieldFrame question={question} required={required} error={error} status={status} anchorId={anchorId} grouped>
      {(a) => (
        <RadioGroup {...radiosA11y(a)} value={selected} onChange={(_, d) => onChange(d.value)} onBlur={onBlur}>
          {(question.options ?? []).map((o) => (
            <Radio key={o.id} value={o.id} label={o.label} />
          ))}
        </RadioGroup>
      )}
    </AppFieldFrame>
  );
}
