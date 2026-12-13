/**
 * AppRadioGroup: a labelled group of radios (one fixed control for a choice question).
 * Each option has a text label and an optional hint shown after it.
 */
import { Field, Radio, RadioGroup } from '@fluentui/react-components';

export interface AppRadioOption {
  value: string;
  label: string;
  hint?: string;
}

export interface AppRadioGroupProps {
  label: string;
  options: readonly AppRadioOption[];
  /** Selected value, or undefined when nothing is chosen (unanswered is not "No"). */
  value: string | undefined;
  onChange: (value: string) => void;
  /** Stacked (the default) or side by side, for a short choice that sits beside another control. */
  layout?: 'vertical' | 'horizontal';
}

export function AppRadioGroup({ label, options, value, onChange, layout = 'vertical' }: AppRadioGroupProps) {
  return (
    <Field label={label}>
      <RadioGroup layout={layout} value={value ?? ''} onChange={(_, data) => onChange(data.value)}>
        {options.map((o) => (
          <Radio key={o.value} value={o.value} label={o.hint ? `${o.label} · ${o.hint}` : o.label} />
        ))}
      </RadioGroup>
    </Field>
  );
}
