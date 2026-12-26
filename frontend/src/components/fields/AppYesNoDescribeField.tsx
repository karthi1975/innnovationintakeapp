/**
 * yesNoDescribe: the yes/no radios, with a describe box revealed on Yes. The text typed in the box is
 * kept when the answer flips to No and comes back if it flips to Yes again (Dyn-2).
 */
import { Label, Radio, RadioGroup, Textarea, makeStyles, tokens } from '@fluentui/react-components';
import { useId } from 'react';
import type { Question } from '@intake/shared/definitions/types';
import { AppFieldFrame, radiosA11y } from './AppFieldFrame.tsx';
import { PhiCaption, usePhiDescription } from './PhiCaption.tsx';
import type { FieldControlProps } from './types.ts';
import { asYesNoDescribe } from './values.ts';

export const formatYesNoDescribe = (_q: Question, value: unknown): string => {
  const v = asYesNoDescribe(value);
  if (!v) return '';
  const answer = v.value ? 'Yes' : 'No';
  return v.value && v.describe?.trim() ? `${answer}: ${v.describe.trim()}` : answer;
};

const useStyles = makeStyles({
  describe: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalXS,
    marginTop: tokens.spacingVerticalS,
  },
});

export function AppYesNoDescribeField({ question, value, onChange, onBlur, required, error, phiWarning, status, anchorId }: FieldControlProps) {
  const styles = useStyles();
  const uid = useId();
  const phi = usePhiDescription(`${uid}-phi`, phiWarning);
  const v = asYesNoDescribe(value);
  const emit = (next: { value: boolean; describe?: string | undefined }): void => {
    onChange(next.describe === undefined || next.describe === '' ? { value: next.value } : { value: next.value, describe: next.describe });
  };
  return (
    <AppFieldFrame question={question} required={required} error={error} status={status} anchorId={anchorId} grouped>
      {(a) => (
        <>
          <RadioGroup
            {...radiosA11y(a)}
            layout="horizontal"
            value={v === undefined ? '' : v.value ? 'yes' : 'no'}
            onChange={(_, d) => emit({ value: d.value === 'yes', describe: v?.describe })}
            onBlur={onBlur}
          >
            <Radio value="yes" label="Yes" />
            <Radio value="no" label="No" />
          </RadioGroup>
          {v?.value ? (
            <div className={styles.describe}>
              <Label htmlFor={`${a.id}-describe`}>Describe it</Label>
              <Textarea
                id={`${a.id}-describe`}
                aria-describedby={phi.id}
                rows={3}
                readOnly={a.readOnly || undefined}
                resize="vertical"
                style={{ width: '100%' }}
                value={v.describe ?? ''}
                onChange={(_, d) => emit({ value: true, describe: d.value })}
                onBlur={onBlur}
              />
              {phi.showCaption ? <PhiCaption id={`${uid}-phi`} /> : null}
            </div>
          ) : null}
        </>
      )}
    </AppFieldFrame>
  );
}
