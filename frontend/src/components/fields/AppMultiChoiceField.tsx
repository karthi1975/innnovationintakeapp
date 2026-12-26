/** multiChoice: a checkbox group. An option that allows other text reveals an Input in place. */
import { Checkbox, Input, Label, makeStyles, tokens } from '@fluentui/react-components';
import type { MultiChoiceAnswer, Question } from '@intake/shared/definitions/types';
import { useId } from 'react';
import { density } from '../../theme/density.ts';
import { AppFieldFrame, groupA11y } from './AppFieldFrame.tsx';
import { useFieldWidths } from './fieldWidths.ts';
import { PhiCaption, usePhiDescription } from './PhiCaption.tsx';
import type { FieldControlProps } from './types.ts';
import { asMulti } from './values.ts';

export const formatMulti = (q: Question, value: unknown): string => {
  const m = asMulti(value);
  if (!m) return '';
  const labels = m.selected.map((id) => q.options?.find((o) => o.id === id)?.label ?? id);
  if (m.other?.trim()) labels.push(`Other: ${m.other.trim()}`);
  return labels.join(', ');
};

const useStyles = makeStyles({
  group: { display: 'flex', flexDirection: 'column' },
  other: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalXS,
    marginLeft: density.gap.page,
    marginBottom: tokens.spacingVerticalS,
  },
});

export function AppMultiChoiceField({ question, value, onChange, onBlur, required, error, phiWarning, status, anchorId }: FieldControlProps) {
  const styles = useStyles();
  const widths = useFieldWidths();
  const uid = useId();
  const phi = usePhiDescription(`${uid}-phi`, phiWarning);
  const current = asMulti(value) ?? { selected: [] };
  const emit = (draft: MultiChoiceAnswer): void => {
    // Details only make sense while an option that takes them is selected.
    const takesOther = (question.options ?? []).some((o) => o.allowsOtherText && draft.selected.includes(o.id));
    const { other, ...rest } = draft;
    const next: MultiChoiceAnswer = takesOther && other !== undefined ? { ...rest, other } : rest;
    const hasOther = (next.other ?? '').trim() !== '';
    onChange(next.selected.length === 0 && !hasOther ? undefined : next);
  };
  return (
    <AppFieldFrame question={question} required={required} error={error} status={status} anchorId={anchorId} grouped>
      {(a) => (
        <div role="group" className={styles.group} {...groupA11y(a)} onBlur={onBlur}>
          {(question.options ?? []).map((o) => {
            const checked = current.selected.includes(o.id);
            return (
              <div key={o.id}>
                <Checkbox
                  label={o.label}
                  checked={checked}
                  aria-readonly={a.readOnly || undefined}
                  onChange={(_, d) => {
                    const selected = d.checked ? [...current.selected, o.id] : current.selected.filter((s) => s !== o.id);
                    emit({ ...current, selected });
                  }}
                />
                {o.allowsOtherText && checked ? (
                  <div className={styles.other}>
                    <Label htmlFor={`${uid}-other`}>{`Tell us more about "${o.label}"`}</Label>
                    <Input
                      id={`${uid}-other`}
                      className={widths.wide}
                      aria-describedby={phi.id}
                      readOnly={a.readOnly || undefined}
                      value={current.other ?? ''}
                      onChange={(_, d) => emit({ ...current, other: d.value })}
                    />
                    {phi.showCaption ? <PhiCaption id={`${uid}-phi`} /> : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </AppFieldFrame>
  );
}
