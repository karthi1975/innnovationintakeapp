/**
 * Small form controls for the definition editor: a labelled text box that saves when it loses focus (one typed edit
 * per change, not one per key), a labelled text area likewise, and a labelled list to pick from.
 */
import { Field, Input, Select, Textarea, makeStyles } from '@fluentui/react-components';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { density } from '../../theme/density.ts';
import { useKept } from './keptWords.ts';
import { moment, useTypingApi, type ScreenVersion } from './typing.ts';

/**
 * The text being typed. It follows the saved value when nobody is typing. When the saved value changes under words
 * that are not sent yet, the words stay (and the cursor with them) and the box says so. Sending them is judged against
 * the version the person STARTED from, so a colleague's change is a conflict and never overwritten unseen.
 * With `kept`, words that could not be saved come back when the item is opened again (`keptWords.ts`).
 * A typing session starts at the first key after the box equalled the saved value, and ends when it equals it again.
 */
export interface TypedKept {
  first: { text: string; started: TypingStart | null } | undefined;
  firstAt: number;
  stays: () => boolean;
}
export interface TypingStart {
  version: ScreenVersion;
  value: string;
}
export function useTyped(value: string, kept?: TypedKept) {
  const typing = useTypingApi();
  const id = useId();
  const [text, setText] = useState(kept?.first?.text ?? value);
  const [seen, setSeen] = useState(value);
  const [resets, setResets] = useState(typing.resets);
  const [started, setStarted] = useState<TypingStart | null>(kept?.first?.started ?? null);
  /** When the last key was pressed (`moment`). */
  const [typedAt, setTypedAt] = useState(kept?.firstAt ?? 0);
  /** Words the server refused, to be put back in the box; `value` is the saved one again by then. */
  const [back, setBack] = useState<{ text: string; started: TypingStart | null; typedAt: number } | null>(null);
  const replaced = typing.resets !== resets;
  if (replaced) setResets(typing.resets);
  if (back !== null) {
    setBack(null);
    setSeen(value);
    if (typedAt <= back.typedAt) {
      setText(back.text);
      setStarted(back.started);
    } else if (started && back.started) setStarted({ ...started, value: back.started.value }); // typed on meanwhile: from the same saved words
  } else if (replaced && typedAt <= typing.resets && kept?.stays() !== true) {
    // The person replaced what is shown (discard, See theirs, Keep theirs): the box shows it, unless they typed after they chose.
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
    setTypedAt(moment());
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
  return { text, change, under, settle, run, started, startedAt: started?.version ?? null, typedAt, putBack: setBack } as const;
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
  /** Names the box among those of its item, where its label is not the same all the time ("Answer 2" of a row that can move). */
  field?: string | undefined;
}

/** A box that sends its words when it is left. Words that fail their check are not sent, and the server may refuse others: they and the message are kept for the item. */
function useCommit({ label, value, onCommit, check, field = label }: CommitTextProps) {
  const { resets, follow } = useTypingApi();
  const kept = useKept<{ text: string; started: TypingStart | null; said: string; refused?: boolean }>(`text ${field}`);
  const { text, change: typed, under, settle, run, started, typedAt, putBack } = useTyped(value, kept);
  /** The words the server refused. They are sent again when they are other words. */
  const [refused, setRefused] = useState(kept.first?.refused ? kept.first.text : null);
  const lastKey = useRef(typedAt);
  const change = (v: string): void => {
    typed(v);
    lastKey.current = moment();
  };
  const [said, setSaid] = useState<{ words: string; resets: number } | null>(kept.first ? { words: kept.first.said, resets } : null);
  const same = text.trim() === value;
  useEffect(() => {
    if (same) kept.forget();
  }, [same, kept]);
  const send = async (next: string): Promise<void> => {
    const pressed = lastKey.current;
    const reason = await follow?.(() => run(() => onCommit(next)));
    if (typeof reason !== 'string') return;
    putBack({ text: next, started, typedAt });
    if (lastKey.current !== pressed) return; // other words by now: leaving the box sends those
    kept.keep({ text: next, started, said: `Not saved. ${reason}`, refused: true }, typedAt);
    setRefused(next);
    setSaid({ words: `Not saved. ${reason}`, resets });
  };
  const finish = (): void => {
    const next = settle();
    if (next === refused && next !== value) return;
    setRefused(null);
    const words = check?.(next) ?? null;
    setSaid(words === null ? null : { words, resets });
    if (words !== null && next !== value) kept.keep({ text: next, started, said: words }, typedAt);
    else kept.forget();
    if (words !== null || next === value) return;
    if (follow) void send(next);
    else run(() => onCommit(next));
  };
  // Words that were replaced take their message with them.
  const problem = said !== null && (said.resets === resets || kept.stays()) ? said.words : null;
  return { text, change, under, problem, finish } as const;
}

export function CommitInput(props: CommitTextProps) {
  const { label, hint, required, disabled } = props;
  const { text, change, under, problem, finish } = useCommit(props);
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

/** A long text is shown whole: the box is as tall as its words, up to 12 lines, then scrolls inside itself. The person can still drag it. */
function useGrows(text: string) {
  const box = useRef<HTMLTextAreaElement>(null);
  const width = useRef(0);
  const fit = useCallback((): void => {
    const el = box.current;
    if (el && el.scrollHeight > el.clientHeight) el.style.height = `${el.scrollHeight}px`;
  }, []);
  useLayoutEffect(fit, [text, fit]);
  // The words wrap to more lines when the pane gets narrower, and a hidden box has no height until it is shown.
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const seen = new ResizeObserver(() => {
      // Only a new width: a height the person dragged is theirs.
      if (el.clientWidth !== width.current) fit();
      width.current = el.clientWidth;
    });
    seen.observe(el);
    return () => seen.disconnect();
  }, [fit]);
  return box;
}

/** Fluent stops the box itself short of the limit below; the words inside have the same room. */
const useGrowStyles = makeStyles({ root: { maxHeight: 'none' }, box: { maxHeight: density.growMax } });

export function CommitTextarea({ rows = 3, ...props }: CommitTextProps & { rows?: number }) {
  const { label, hint, required, disabled } = props;
  const grow = useGrowStyles();
  const { text, change, under, problem, finish } = useCommit(props);
  const box = useGrows(text);
  return (
    <Field
      label={label}
      {...(hint ? { hint } : {})}
      {...(required ? { required } : {})}
      validationState={problem ? 'error' : under ? 'warning' : 'none'}
      {...(problem ? { validationMessage: problem } : under ? { validationMessage: SOMEONE_CHANGED } : {})}
    >
      <Textarea
        className={grow.root}
        textarea={{ ref: box, className: grow.box }}
        value={text}
        rows={rows}
        resize="vertical"
        disabled={disabled}
        onChange={(_, d) => change(d.value)}
        onBlur={finish}
      />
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
