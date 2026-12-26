/**
 * Small form controls for the definition editor: a labelled text box that saves when it loses focus (one typed edit
 * per change, not one per key), a labelled text area likewise, and a labelled list to pick from.
 */
import { Field, Input, Select, Textarea, makeStyles } from '@fluentui/react-components';
import { useEffect, useId, useState } from 'react';
import { useTypingApi, type ScreenVersion } from './typing.ts';

/**
 * The text being typed. It follows the saved value when nobody is typing. When the saved value changes under words
 * that are not sent yet, the words stay (and the cursor with them) and the box says so. Sending them is judged against
 * the version the person STARTED from, so a colleague's change is a conflict and never overwritten unseen.
 * A typing session starts at the first key after the box equalled the saved value, and ends when it equals it again.
 */
export function useTyped(value: string) {
  const typing = useTypingApi();
  const id = useId();
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState(value);
  const [resets, setResets] = useState(typing.resets);
  const [started, setStarted] = useState<{ version: ScreenVersion; value: string } | null>(null);
  if (typing.resets !== resets) {
    // The person replaced what is shown (discard, See theirs, Keep theirs): the box shows it.
    setResets(typing.resets);
    setSeen(value);
    setText(value);
    setStarted(null);
  } else if (value !== seen) {
    setSeen(value);
    if (text.trim() === seen || text.trim() === value) {
      setText(value);
      setStarted(null);
    }
  }
  /** The saved value moved while words were being typed, and they are not the same as it now. */
  const under = started !== null && value !== started.value && text.trim() !== value;
  useEffect(() => {
    typing.keep(id, under);
    return () => typing.keep(id, false);
  }, [under, id, typing]);
  const change = (v: string): void => {
    if (started === null || text.trim() === value) setStarted({ version: typing.snapshot(), value });
    setText(v);
  };
  /** The words as they will be sent (trimmed, and the box shows the same). Ends the session when nothing is to send. */
  const settle = (): string => {
    const next = text.trim();
    if (next !== text) setText(next);
    if (next === value) setStarted(null);
    return next;
  };
  /** Run `commit` (which sends) against the version typing began from. */
  const run = (commit: () => void): void => {
    if (started) typing.withSeen(started.version, commit);
    else commit();
  };
  return { text, change, under, settle, run, startedAt: started?.version ?? null } as const;
}

export const SOMEONE_CHANGED = 'Someone else changed this while you were typing. Your words are kept. Leaving the box sends them, and then you choose between theirs and yours.';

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
  const { text, change, under, settle, run } = useTyped(value);
  const [problem, setProblem] = useState<string | null>(null);
  const finish = (): void => {
    const next = settle();
    const msg = check?.(next) ?? null;
    setProblem(msg);
    if (msg === null && next !== value) run(() => onCommit(next));
  };
  return (
    <Field
      label={label}
      {...(hint ? { hint } : {})}
      {...(required ? { required } : {})}
      validationState={problem ? 'error' : under ? 'warning' : 'none'}
      {...(problem ? { validationMessage: problem } : under ? { validationMessage: SOMEONE_CHANGED } : {})}
    >
      <Input value={text} disabled={disabled} onChange={(_, d) => change(d.value)} onBlur={finish} />
    </Field>
  );
}

export function CommitTextarea({ label, value, onCommit, check, hint, required, disabled, rows = 3 }: CommitTextProps & { rows?: number }) {
  const { text, change, under, settle, run } = useTyped(value);
  const [problem, setProblem] = useState<string | null>(null);
  const finish = (): void => {
    const next = settle();
    const msg = check?.(next) ?? null;
    setProblem(msg);
    if (msg === null && next !== value) run(() => onCommit(next));
  };
  return (
    <Field
      label={label}
      {...(hint ? { hint } : {})}
      {...(required ? { required } : {})}
      validationState={problem ? 'error' : under ? 'warning' : 'none'}
      {...(problem ? { validationMessage: problem } : under ? { validationMessage: SOMEONE_CHANGED } : {})}
    >
      <Textarea value={text} rows={rows} resize="vertical" disabled={disabled} onChange={(_, d) => change(d.value)} onBlur={finish} />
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

/** A list is never wider than its place: a long answer is cut inside it, not pushed out of the window. */
const useSelectStyles = makeStyles({ fit: { minWidth: 0, maxWidth: '100%' } });

export function SelectField({ label, value, choices, onChange, hint, placeholder, disabled, hideLabel }: SelectFieldProps) {
  const fit = useSelectStyles().fit;
  const select = (
    <Select className={fit} aria-label={hideLabel ? label : undefined} value={value} disabled={disabled} onChange={(_, d) => onChange(d.value)}>
      {placeholder !== undefined ? <option value="">{placeholder}</option> : null}
      {choices.map((c) => (
        <option key={c.value} value={c.value}>
          {c.label}
        </option>
      ))}
    </Select>
  );
  return hideLabel ? (
    select
  ) : (
    <Field label={label} {...(hint ? { hint } : {})}>
      {select}
    </Field>
  );
}
