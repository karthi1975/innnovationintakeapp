/**
 * yesNo: two radios side by side. Radios, not a switch, so "unanswered" is visibly different from
 * "No" (HCI Constraints). Unanswered is `undefined`; nothing is pre-selected.
 */
import { Radio, RadioGroup } from '@fluentui/react-components';
import type { Question } from '@intake/shared/definitions/types';
import { AppFieldFrame, radiosA11y } from './AppFieldFrame.tsx';
import type { FieldControlProps } from './types.ts';
import { asBool } from './values.ts';

export const formatYesNo = (_q: Question, value: unknown): string => {
  const b = asBool(value);
  return b === undefined ? '' : b ? 'Yes' : 'No';
};

export function AppYesNoField({ question, value, onChange, onBlur, required, error, status, anchorId }: FieldControlProps) {
  const b = asBool(value);
  return (
    <AppFieldFrame question={question} required={required} error={error} status={status} anchorId={anchorId} grouped>
      {(a) => (
        <RadioGroup
          {...radiosA11y(a)}
          layout="horizontal"
          value={b === undefined ? '' : b ? 'yes' : 'no'}
          onChange={(_, d) => onChange(d.value === 'yes')}
          onBlur={onBlur}
        >
          <Radio value="yes" label="Yes" />
          <Radio value="no" label="No" />
        </RadioGroup>
      )}
    </AppFieldFrame>
  );
}
