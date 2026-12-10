/** shortText: Field frame + Input, with the patient-details caption. */
import { Input } from '@fluentui/react-components';
import type { Question } from '@intake/shared/definitions/types';
import { AppFieldFrame, inputA11y } from './AppFieldFrame.tsx';
import { useFieldWidths } from './fieldWidths.ts';
import type { FieldControlProps } from './types.ts';
import { asText } from './values.ts';

export const formatText = (_q: Question, value: unknown): string => asText(value);

export function AppTextField({ question, value, onChange, onBlur, required, error, phiWarning, status, anchorId }: FieldControlProps) {
  const widths = useFieldWidths();
  return (
    <AppFieldFrame question={question} required={required} error={error} phiCaption={phiWarning} status={status} anchorId={anchorId}>
      {(a) => (
        <Input
          {...inputA11y(a)}
          className={widths.wide}
          value={asText(value)}
          onChange={(_, d) => onChange(d.value === '' ? undefined : d.value)}
          onBlur={onBlur}
        />
      )}
    </AppFieldFrame>
  );
}
