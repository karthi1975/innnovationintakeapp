/**
 * Contacts (D-58 as corrected): a person or mailbox an Admin types in. Each field is checked beside itself as soon
 * as it loses focus, and a contact is saved only when its name and email are valid. A missing contact says
 * "Contact not set yet" in words; nothing is invented.
 *
 * HCI: Feedback (the problem is beside the box that has it), Tolerance (nothing invalid is saved; removing a
 * contact names it), Equity (every box has a label that includes which contact it belongs to).
 */
import { Field, Input, makeStyles, tokens } from '@fluentui/react-components';
import type { Contact } from '@intake/shared/definitions/doors';
import { useRef, useState } from 'react';
import { brand } from '../../../theme/colors.ts';
import { density, textStyle } from '../../../theme/density.ts';
import { AppButton } from '../../common/index.ts';
import { border, pad, radius } from '../../common/styles.ts';
import { SOMEONE_CHANGED, useTyped, type TypingStart } from '../controls.tsx';
import { useHadKept, useKept } from '../keptWords.ts';
import { moment, useTypingApi } from '../typing.ts';
import { contactProblems, toContact, type ContactProblems } from './doorModel.ts';

const useStyles = makeStyles({
  box: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight, ...border(brand.saltFlat), ...radius(tokens.borderRadiusMedium), ...pad(density.pad.rowV, density.pad.rowH), backgroundColor: brand.white },
  fields: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(0, 1fr))', columnGap: density.gap.inline, rowGap: density.gap.tight },
  stack: { display: 'flex', flexDirection: 'column', rowGap: density.gap.inline },
  actions: { display: 'flex', flexWrap: 'wrap', columnGap: density.gap.inline },
  note: { ...textStyle.small, color: brand.slateGray, margin: 0 },
  none: { ...textStyle.body, margin: 0 },
});

type Touched = Partial<Record<keyof ContactProblems, boolean>>;

/** A contact that is not valid yet is not sent: its words are kept for the item (`keptWords.ts`). */
interface KeptContact {
  boxes: Record<keyof ContactProblems, { text: string; started: TypingStart | null }>;
  touched: Touched;
  /** The server refused it: why, and the box that was left. */
  said?: Said;
}
interface Said {
  box: keyof ContactProblems;
  words: string;
}
const BOXES = ['name', 'email', 'role'] as const;
const fieldOf = (label: string): string => `contact ${label}`;

export interface ContactFieldsProps {
  /** Names the contact in every box label, for example "Form owner". */
  label: string;
  value: Contact | null;
  /** Called with a valid contact, only when it changed. */
  onCommit: (c: Contact) => void;
  /** The server refused it. Its words are kept, for a place that was closed when they were sent. */
  onRefused?: (() => void) | undefined;
  onRemove?: (() => void) | undefined;
  removeLabel?: string | undefined;
}

export function ContactFields({ label, value, onCommit, onRefused, onRemove, removeLabel }: ContactFieldsProps) {
  const styles = useStyles();
  const typing = useTypingApi();
  // Each box follows its own saved value, and keeps typed words when it moves under them (see `useTyped`).
  const kept = useKept<KeptContact>(fieldOf(label));
  const from = (k: keyof ContactProblems) => ({ first: kept.first?.boxes[k], firstAt: kept.firstAt, stays: kept.stays });
  const name = useTyped(value?.name ?? '', from('name'));
  const email = useTyped(value?.email ?? '', from('email'));
  const role = useTyped(value?.role ?? '', from('role'));
  const boxes = { name, email, role } as const;
  const [touched, setTouched] = useState<Touched>(kept.first?.touched ?? {});
  const [said, setSaid] = useState<Said | null>(kept.first?.said ?? null);
  const lastKey = useRef(kept.firstAt);
  const text = { name: name.text, email: email.text, role: role.text };
  const problems = contactProblems(text);
  // A refusal is about these very words, and goes when they are replaced or changed.
  const same = (k: keyof ContactProblems): boolean => text[k].trim() === (value?.[k] ?? '');
  const refused = said !== null && !(same('name') && same('email') && same('role')) ? said : null;
  const shown = (k: keyof ContactProblems): string | undefined => (touched[k] ? problems[k] : undefined) ?? (refused?.box === k ? refused.words : undefined);

  const send = async (k: keyof ContactProblems, run: () => void, words: KeptContact): Promise<void> => {
    if (!typing.follow) return run();
    const pressed = lastKey.current;
    const at = Math.max(name.typedAt, email.typedAt, role.typedAt);
    const reason = await typing.follow(run);
    if (reason === null) return;
    for (const b of BOXES) boxes[b].putBack({ ...words.boxes[b], typedAt: at });
    if (lastKey.current !== pressed) return; // other words by now: leaving the box sends those
    const why = { box: k, words: `Not saved. ${reason}` };
    kept.keep({ ...words, said: why }, at);
    setSaid(why);
    onRefused?.();
  };

  const leave = (k: keyof ContactProblems): void => {
    const left = { ...touched, [k]: true };
    setTouched(left);
    for (const b of Object.values(boxes)) b.settle();
    if (refused) return;
    const now: KeptContact = {
      boxes: { name: { text: text.name.trim(), started: name.started }, email: { text: text.email.trim(), started: email.started }, role: { text: text.role.trim(), started: role.started } },
      touched: left,
    };
    if (Object.keys(problems).length > 0) {
      const words = name.text.trim() !== (value?.name ?? '') || email.text.trim() !== (value?.email ?? '') || role.text.trim() !== (value?.role ?? '');
      if (words) kept.keep(now, Math.max(name.typedAt, email.typedAt, role.typedAt));
      else kept.forget();
      return;
    }
    kept.forget();
    const next = toContact(text);
    if (value === null || value.name !== next.name || value.email !== next.email || (value.role ?? '') !== (next.role ?? '')) {
      // Judged against the oldest version any of the three boxes started from.
      const oldest = Object.values(boxes)
        .map((b) => b.startedAt)
        .filter((v): v is NonNullable<typeof v> => v !== null)
        .sort((x, y) => x.rev - y.rev)[0];
      void send(k, () => (oldest ? typing.withSeen(oldest, () => onCommit(next)) : onCommit(next)), now);
    }
  };
  const box = (k: keyof ContactProblems, caption: string, optional = false) => {
    const msg = shown(k);
    const b = boxes[k];
    const warn = !msg && b.under;
    return (
      <Field label={`${label}: ${caption}`} {...(optional ? { hint: 'Optional' } : {})} validationState={msg ? 'error' : warn ? 'warning' : 'none'} {...(msg ? { validationMessage: msg } : warn ? { validationMessage: SOMEONE_CHANGED } : {})}>
        <Input value={b.text} {...(k === 'email' ? { type: 'email' as const } : {})} onChange={(_, d) => {
          b.change(d.value);
          lastKey.current = moment();
          setSaid(null);
        }} onBlur={() => leave(k)} />
      </Field>
    );
  };
  return (
    <div className={styles.box} role="group" aria-label={label}>
      <div className={styles.fields}>
        {box('name', 'name')}
        {box('email', 'email')}
        {box('role', 'role', true)}
      </div>
      {onRemove ? (
        <div className={styles.actions}>
          <AppButton variant="ghost" aria-label={removeLabel ?? `Remove ${label}`} onClick={onRemove}>
            Remove
          </AppButton>
        </div>
      ) : null}
    </div>
  );
}

export interface ContactSlotProps {
  label: string;
  value: Contact | null;
  onChange: (c: Contact | null) => void;
  /** Said when nothing is set. */
  hint?: string | undefined;
}

/** One contact that may be missing: "Contact not set yet" until an Admin adds it. */
export function ContactSlot({ label, value, onChange, hint }: ContactSlotProps) {
  const styles = useStyles();
  const [adding, setAdding] = useState(useHadKept(fieldOf(label)));
  if (value === null && !adding) {
    return (
      <div className={styles.box} role="group" aria-label={label}>
        <p className={styles.none}>
          <strong>{label}:</strong> Contact not set yet.
        </p>
        {hint ? <p className={styles.note}>{hint}</p> : null}
        <div className={styles.actions}>
          <AppButton variant="secondary" aria-label={`Set a contact, ${label}`} onClick={() => setAdding(true)}>
            Set a contact
          </AppButton>
        </div>
      </div>
    );
  }
  return (
    <ContactFields
      label={label}
      value={value}
      onCommit={(c) => {
        setAdding(false);
        onChange(c);
      }}
      onRefused={() => setAdding(value === null)}
      onRemove={() => {
        setAdding(false);
        onChange(null);
      }}
      removeLabel={value ? `Remove ${label}: ${value.name}` : `Cancel ${label}`}
    />
  );
}

export interface ContactListProps {
  label: string;
  contacts: readonly Contact[];
  onChange: (next: Contact[]) => void;
}

/** The contacts of an IT domain: any number, each added and checked one at a time. */
export function ContactList({ label, contacts, onChange }: ContactListProps) {
  const styles = useStyles();
  const fresh = `New ${label.toLowerCase()}`;
  const [adding, setAdding] = useState(useHadKept(fieldOf(fresh)));
  return (
    <div className={styles.stack}>
      {contacts.length === 0 && !adding ? <p className={styles.none}>Contact not set yet.</p> : null}
      {contacts.map((c, i) => (
        <ContactFields
          key={i}
          label={`${label} ${i + 1}`}
          value={c}
          onCommit={(next) => onChange(contacts.map((x, j) => (j === i ? next : x)))}
          onRemove={() => onChange(contacts.filter((_, j) => j !== i))}
          removeLabel={`Remove ${label} ${i + 1}: ${c.name}`}
        />
      ))}
      {adding ? (
        <ContactFields
          label={fresh}
          value={null}
          onCommit={(c) => {
            setAdding(false);
            onChange([...contacts, c]);
          }}
          onRefused={() => setAdding(true)}
          onRemove={() => setAdding(false)}
          removeLabel={`Cancel the new ${label.toLowerCase()}`}
        />
      ) : null}
      <div className={styles.actions}>
        <AppButton variant="secondary" disabledFocusable={adding} onClick={adding ? undefined : () => setAdding(true)}>
          Add a contact
        </AppButton>
      </div>
    </div>
  );
}
