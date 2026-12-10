/**
 * Small form controls for the definition editor: a labelled text box that saves when it loses focus (one typed edit
 * per change, not one per key), a labelled text area likewise, and a labelled list to pick from.
 */
import { Field, Input, Select, Textarea } from '@fluentui/react-components';
import { useState } from 'react';

/** The text being typed, which follows the saved value whenever that changes from outside. */
function useTyped(value: string): readonly [string, (v: string) => void] {
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    setText(value);
  }
  return [text, setText];
}

export interface CommitTextProps {
  label: string;
  value: string;
  /** Called with the trimmed text when it changed and passed `check`. */
  onCommit: (text: string) => void;
  /** A message when the text may not be saved; nothing is sent and the box keeps what was typed. */
  check?: ((text: string) => string | null) | undefined;
  hint?: string | undefined;
  required?: boolean | undefined;
  disabled?: boolean | undefined;
}

export function CommitInput({ label, value, onCommit, check, hint, required, disabled }: CommitTextProps) {
  const [text, setText] = useTyped(value);
  const [problem, setProblem] = useState<string | null>(null);
  const finish = (): void => {
    const next = text.trim();
    const msg = check?.(next) ?? null;
    setProblem(msg);
    if (msg === null && next !== value) onCommit(next);
  };
  return (
    <Field label={label} {...(hint ? { hint } : {})} {...(required ? { required } : {})} validationState={problem ? 'error' : 'none'} {...(problem ? { validationMessage: problem } : {})}>
      <Input value={text} disabled={disabled} onChange={(_, d) => setText(d.value)} onBlur={finish} />
    </Field>
  );
}

export function CommitTextarea({ label, value, onCommit, check, hint, required, disabled, rows = 3 }: CommitTextProps & { rows?: number }) {
  const [text, setText] = useTyped(value);
  const [problem, setProblem] = useState<string | null>(null);
  const finish = (): void => {
    const next = text.trim();
    const msg = check?.(next) ?? null;
    setProblem(msg);
    if (msg === null && next !== value) onCommit(next);
  };
  return (
    <Field label={label} {...(hint ? { hint } : {})} {...(required ? { required } : {})} validationState={problem ? 'error' : 'none'} {...(problem ? { validationMessage: problem } : {})}>
      <Textarea value={text} rows={rows} resize="vertical" disabled={disabled} onChange={(_, d) => setText(d.value)} onBlur={finish} />
    </Field>
  );
}

export interface Choice {
  value: string;
  label: string;
}

export interface SelectFieldProps {
  label: string;
  value: string;
  choices: readonly Choice[];
  onChange: (value: string) => void;
  hint?: string | undefined;
  /** The first, empty entry ("Choose a question"). */
  placeholder?: string | undefined;
  disabled?: boolean | undefined;
  /** A label read by screen readers but not drawn (inside a row of controls). */
  hideLabel?: boolean | undefined;
}

export function SelectField({ label, value, choices, onChange, hint, placeholder, disabled, hideLabel }: SelectFieldProps) {
  const select = (
    <Select aria-label={hideLabel ? label : undefined} value={value} disabled={disabled} onChange={(_, d) => onChange(d.value)}>
      {placeholder !== undefined ? <option value="">{placeholder}</option> : null}
      {choices.map((c) => (
        <option key={c.value} value={c.value}>
          {c.label}
        </option>
      ))}
    </Select>
  );
  return hideLabel ? select : (
    <Field label={label} {...(hint ? { hint } : {})}>
      {select}
    </Field>
  );
}
