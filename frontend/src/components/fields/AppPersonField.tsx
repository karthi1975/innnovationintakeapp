/**
 * person: a single-selection directory type-ahead (DESIGN-intake-ux 6.2, ADR-9).
 *
 * States: empty, typing (fewer than 2 characters: no search), loading, results, no match, directory
 * unavailable, chosen from the directory, and typed by hand. When the directory is down or has no
 * match the person types a name and work email; the answer is stored with `manual: true` and shown
 * everywhere as "Not checked against the directory" (D-33). Nobody is blocked.
 *
 * The combobox follows the WAI-ARIA pattern: focus stays in the text box, Down/Up move through the
 * results, Enter chooses, Escape closes; counts and failures are announced in a status region.
 */
import { Input, Label, makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { Dismiss16Regular } from '@fluentui/react-icons';
import type { PersonAnswer, Question } from '@intake/shared/definitions/types';
import type { Person } from '@intake/shared/ports/platform';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { AppButton } from '../common/index.ts';
import { border, pad, radius } from '../common/styles.ts';
import { density } from '../../theme/density.ts';
import { useFieldWidths } from './fieldWidths.ts';
import { useDirectory } from './DirectoryContext.tsx';
import { AppFieldFrame } from './AppFieldFrame.tsx';
import { useFieldsReadOnly } from './readOnly.tsx';
import type { FieldControlProps } from './types.ts';
import { asPerson } from './values.ts';

export const NOT_CHECKED = 'Not checked against the directory';
export const MIN_SEARCH_CHARS = 2;
export const SEARCH_DEBOUNCE_MS = 300;
export const MAX_RESULTS = 8;

export const formatPerson = (_q: Question, value: unknown): string => {
  const p = asPerson(value);
  if (!p) return '';
  const base = p.mail ? `${p.displayName} · ${p.mail}` : p.displayName;
  return p.manual ? `${base} (${NOT_CHECKED})` : base;
};

const useStyles = makeStyles({
  root: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalS,
  },
  chip: {
    display: 'inline-flex',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalS,
    width: 'fit-content',
    backgroundColor: tokens.colorNeutralBackground3,
    ...border(tokens.colorNeutralStroke1),
    ...radius(tokens.borderRadiusCircular),
    ...pad(tokens.spacingVerticalXXS, tokens.spacingHorizontalM),
  },
  row: {
    display: 'flex',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalM,
    flexWrap: 'wrap',
  },
  list: {
    listStyleType: 'none',
    margin: 0,
    ...pad('0px', '0px'),
    ...border(tokens.colorNeutralStroke1),
    ...radius(tokens.borderRadiusMedium),
    backgroundColor: tokens.colorNeutralBackground1,
  },
  heading: {
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground2,
    ...pad(tokens.spacingVerticalXS, tokens.spacingHorizontalM),
  },
  option: {
    display: 'flex',
    columnGap: tokens.spacingHorizontalM,
    cursor: 'pointer',
    ...pad(tokens.spacingVerticalSNudge, tokens.spacingHorizontalM),
  },
  active: {
    backgroundColor: tokens.colorNeutralBackground1Selected,
    outlineWidth: tokens.strokeWidthThick,
    outlineStyle: 'solid',
    outlineColor: tokens.colorStrokeFocus2,
    outlineOffset: `calc(-1 * ${tokens.strokeWidthThick})`,
  },
  mail: { color: tokens.colorNeutralForeground2 },
  note: { fontSize: tokens.fontSizeBase300 },
  manual: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalS,
    maxWidth: density.width.measure,
  },
  manualField: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalXXS,
  },
  marker: {
    fontWeight: tokens.fontWeightSemibold,
    fontSize: tokens.fontSizeBase300,
  },
});

type Outcome = { text: string; nonce: number; status: 'ok'; people: Person[] } | { text: string; nonce: number; status: 'down' };

function ManualPerson({
  value,
  onChange,
  onBlur,
  onBack,
}: {
  value: PersonAnswer | undefined;
  onChange: FieldControlProps['onChange'];
  onBlur?: (() => void) | undefined;
  onBack: () => void;
}) {
  const styles = useStyles();
  const widths = useFieldWidths();
  const uid = useId();
  const readOnly = useFieldsReadOnly();
  const [name, setName] = useState(value?.manual ? value.displayName : '');
  const [mail, setMail] = useState(value?.manual ? (value.mail ?? '') : '');
  const emit = (n: string, m: string): void => {
    const displayName = n.trim();
    onChange(
      displayName === ''
        ? undefined
        : {
            displayName,
            ...(m.trim() ? { mail: m.trim() } : {}),
            manual: true,
          },
    );
  };
  return (
    <div className={styles.manual}>
      <div className={styles.manualField}>
        <Label htmlFor={`${uid}-name`}>Name</Label>
        <Input
          className={widths.wide}
          id={`${uid}-name`}
          autoComplete="off"
          readOnly={readOnly || undefined}
          value={name}
          onChange={(_, d) => {
            setName(d.value);
            emit(d.value, mail);
          }}
          onBlur={onBlur}
        />
      </div>
      <div className={styles.manualField}>
        <Label htmlFor={`${uid}-mail`}>Work email</Label>
        <Input
          className={widths.wide}
          id={`${uid}-mail`}
          type="email"
          autoComplete="off"
          readOnly={readOnly || undefined}
          value={mail}
          onChange={(_, d) => {
            setMail(d.value);
            emit(name, d.value);
          }}
          onBlur={onBlur}
        />
      </div>
      <div className={styles.note}>What you type here is kept as you entered it.</div>
      {name.trim() ? <div className={styles.marker}>{`${NOT_CHECKED}.`}</div> : null}
      <div>
        <AppButton variant="ghost" disabledFocusable={readOnly} onClick={onBack}>
          Search the directory instead
        </AppButton>
      </div>
    </div>
  );
}

export function AppPersonField({ question, value, onChange, onBlur, required, error, status, anchorId }: FieldControlProps) {
  const styles = useStyles();
  const widths = useFieldWidths();
  const uid = useId();
  const directory = useDirectory();
  const person = asPerson(value);
  const [query, setQuery] = useState('');
  const [outcome, setOutcome] = useState<Outcome | undefined>(undefined);
  const [nonce, setNonce] = useState(0);
  const [dismissed, setDismissed] = useState(false);
  const [active, setActive] = useState(-1);
  const [manualOpen, setManualOpen] = useState(false);
  const inputRef = useRef<HTMLDivElement>(null);
  const refocus = useRef(false);

  const text = query.trim();
  const tooShort = text.length < MIN_SEARCH_CHARS;

  useEffect(() => {
    if (text.length < MIN_SEARCH_CHARS) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      directory.client.search(text).then(
        (people) => {
          if (!cancelled) setOutcome({ text, nonce, status: 'ok', people });
        },
        () => {
          if (!cancelled) setOutcome({ text, nonce, status: 'down' });
        },
      );
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [text, nonce, directory.client]);

  useEffect(() => {
    if (refocus.current && inputRef.current) {
      refocus.current = false;
      inputRef.current.querySelector('input')?.focus();
    }
  });

  const current = !tooShort && outcome?.text === text && outcome.nonce === nonce ? outcome : undefined;
  const loading = !tooShort && current === undefined;
  const down = current?.status === 'down';
  const people = current?.status === 'ok' ? current.people : [];
  const shown = people.slice(0, MAX_RESULTS);
  const noMatch = current?.status === 'ok' && people.length === 0;
  const readOnly = useFieldsReadOnly();
  const listOpen = shown.length > 0 && !dismissed && !readOnly;

  const choose = (p: Person): void => {
    onChange({ oid: p.oid, displayName: p.displayName, mail: p.mail });
    setQuery('');
    setActive(-1);
  };
  const clear = (): void => {
    onChange(undefined);
    setQuery('');
    setManualOpen(false);
    refocus.current = true;
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (readOnly) return;
    if (e.key === 'ArrowDown' && shown.length > 0) {
      e.preventDefault();
      setDismissed(false);
      setActive((i) => (i + 1) % shown.length);
    } else if (e.key === 'ArrowUp' && shown.length > 0) {
      e.preventDefault();
      setActive((i) => (i <= 0 ? shown.length - 1 : i - 1));
    } else if (e.key === 'Enter' && listOpen && active >= 0 && shown[active]) {
      e.preventDefault();
      choose(shown[active]);
    } else if (e.key === 'Escape' && listOpen) {
      e.preventDefault();
      setDismissed(true);
      setActive(-1);
    }
  };

  let announcement = '';
  if (loading) announcement = 'Searching the directory…';
  else if (down) announcement = 'The directory search is not working right now.';
  else if (noMatch) announcement = `No one found for "${text}".`;
  else if (current?.status === 'ok') announcement = `${shown.length} ${shown.length === 1 ? 'person' : 'people'} found`;

  const manual = person?.manual === true;
  const chosen = person && !manual ? person : undefined;
  const searching = !chosen && !manual && !manualOpen;
  const showManual = manual || manualOpen || (down && searching);

  return (
    <AppFieldFrame question={question} required={required} error={error} status={status} anchorId={anchorId} grouped>
      {(a) => (
        <div ref={inputRef} role="group" aria-labelledby={a.labelId} aria-describedby={a.describedBy} className={styles.root}>
          {chosen ? (
            <div className={styles.row}>
              <span className={styles.chip}>
                <span>{chosen.mail ? `${chosen.displayName} · ${chosen.mail}` : chosen.displayName}</span>
                <AppButton variant="ghost" size="small" icon={<Dismiss16Regular />} aria-label={`Remove ${chosen.displayName}`} disabledFocusable={readOnly} onClick={clear} />
              </span>
              <AppButton variant="ghost" disabledFocusable={readOnly} onClick={clear}>
                Change
              </AppButton>
            </div>
          ) : null}
          {searching ? (
            <>
              <Input
                className={widths.wide}
                role="combobox"
                aria-label={question.label}
                aria-describedby={`${a.describedBy} ${uid}-hint`}
                aria-invalid={a.invalid || undefined}
                aria-required={a.required || undefined}
                aria-expanded={listOpen}
                aria-controls={`${uid}-list`}
                aria-autocomplete="list"
                aria-activedescendant={listOpen && active >= 0 ? `${uid}-opt-${active}` : undefined}
                id={a.id}
                autoComplete="off"
                readOnly={readOnly || undefined}
                value={query}
                onChange={(_, d) => {
                  setQuery(d.value);
                  setDismissed(false);
                  setActive(-1);
                }}
                onKeyDown={onKeyDown}
                onBlur={onBlur}
              />
              <div id={`${uid}-hint`} className={styles.note}>
                Start typing a name or email. We search the University directory.
              </div>
              <div role="status" aria-live="polite" className={styles.note}>
                {announcement}
                {noMatch ? ' Check the spelling, try their email, or enter a name and email yourself.' : ''}
              </div>
              {listOpen ? (
                <ul id={`${uid}-list`} role="listbox" aria-label="Directory results" className={styles.list}>
                  {directory.label ? (
                    <li role="presentation" className={styles.heading}>
                      {directory.label}
                    </li>
                  ) : null}
                  {shown.map((p, i) => (
                    <li
                      key={p.oid}
                      id={`${uid}-opt-${i}`}
                      role="option"
                      aria-selected={i === active}
                      className={mergeClasses(styles.option, i === active && styles.active)}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => choose(p)}
                    >
                      <span>{p.displayName}</span>
                      <span className={styles.mail}>{p.mail}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <span id={`${uid}-list`} hidden />
              )}
              {people.length > MAX_RESULTS ? <div className={styles.note}>Showing the first {MAX_RESULTS}. Keep typing to narrow.</div> : null}
              {!down && (shown.length > 0 || noMatch) ? (
                <div>
                  <AppButton variant="ghost" disabledFocusable={readOnly} onClick={() => setManualOpen(true)}>
                    {shown.length > 0 ? "Can't find them? Enter a name and email yourself" : 'Enter a name and email yourself'}
                  </AppButton>
                </div>
              ) : null}
            </>
          ) : null}
          {!chosen && showManual ? (
            <>
              {down ? (
                <div className={styles.note}>
                  <div>You can carry on: enter the person yourself.</div>
                  <AppButton variant="ghost" onClick={() => setNonce((n) => n + 1)}>
                    Try again
                  </AppButton>
                </div>
              ) : null}
              <ManualPerson
                value={person}
                onChange={onChange}
                onBlur={onBlur}
                onBack={() => {
                  if (manual) onChange(undefined);
                  setManualOpen(false);
                  setQuery('');
                  refocus.current = true;
                }}
              />
            </>
          ) : null}
        </div>
      )}
    </AppFieldFrame>
  );
}
