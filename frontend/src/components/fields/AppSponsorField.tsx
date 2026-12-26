/**
 * approvedSponsor: a single choice from the approved-sponsor list (ARCH-approved-sponsors 3.6 to 3.8).
 *
 * The submitter picks only from the list: no directory search and no typed entry. States: loading, empty, list
 * open, typing, no match, no approved sponsors yet, list failed, chosen, chosen but no longer approved, and an old
 * typed answer. The one exception is mock testing: when the shell says so (`SponsorContext`), the old directory
 * picker is shown under a note and the list is never fetched.
 *
 * The combobox follows the WAI-ARIA list-autocomplete pattern: focus stays in the text box, Down/Up move through
 * the options (both wrap), Alt+Down opens without moving, Enter chooses, Escape closes and then clears the text,
 * Tab leaves without choosing. Counts and failures are said in one polite status region.
 */
import { Input, makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { Dismiss16Regular } from '@fluentui/react-icons';
import type { SponsorOptionDto } from '@intake/shared/api/sponsors';
import type { PersonAnswer, Question } from '@intake/shared/definitions/types';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { useApprovedSponsors } from '../../hooks/queries/useSponsors.ts';
import { AppButton, AppDisclosure } from '../common/index.ts';
import { border, pad, radius } from '../common/styles.ts';
import { AppFieldFrame } from './AppFieldFrame.tsx';
import { AppPersonField, formatPerson, NOT_CHECKED } from './AppPersonField.tsx';
import { useSponsorContext } from './SponsorContext.tsx';
import { useFieldsReadOnly } from './readOnly.tsx';
import type { FieldControlProps } from './types.ts';
import { useFieldWidths } from './fieldWidths.ts';
import { asPerson } from './values.ts';

export const SPONSOR_HINT = 'Type a name, title or department, or open the list. Only approved sponsors are listed.';
export const SPONSOR_MOCK_NOTE = 'Directory search (mock testing only). Turn it off in Test controls to use the approved list.';

/** "Name · email" for a sponsor chosen from the list; any other answer (an old typed one) reads as the person field does. */
export const formatSponsor = (q: Question, value: unknown): string => {
  const p = asPerson(value);
  if (!p) return '';
  if (p.sponsorId) return p.mail ? `${p.displayName} · ${p.mail}` : p.displayName;
  return formatPerson(q, value);
};

const detailLine = (title: string | undefined, department: string | undefined): string => [title, department].filter((x): x is string => !!x).join(', ');
const chipText = (p: PersonAnswer): string => [p.displayName, detailLine(p.title, p.department), p.mail].filter((x): x is string => !!x).join(' · ');
const optionLine = (s: SponsorOptionDto): string => `${detailLine(s.title, s.department)} · ${s.email}`;

const matches = (s: SponsorOptionDto, text: string): boolean => {
  const needle = text.toLowerCase();
  return [s.name, s.title, s.department, s.email].some((part) => part.toLowerCase().includes(needle));
};

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: tokens.spacingVerticalS },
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
  row: { display: 'flex', alignItems: 'center', columnGap: tokens.spacingHorizontalM, flexWrap: 'wrap' },
  list: {
    listStyleType: 'none',
    margin: 0,
    padding: 0,
    ...border(tokens.colorNeutralStroke1),
    ...radius(tokens.borderRadiusMedium),
    backgroundColor: tokens.colorNeutralBackground1,
  },
  option: {
    display: 'flex',
    flexDirection: 'column',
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
  detail: { color: tokens.colorNeutralForeground2, fontSize: tokens.fontSizeBase200 },
  note: { fontSize: tokens.fontSizeBase300 },
  marker: { fontWeight: tokens.fontWeightSemibold, fontSize: tokens.fontSizeBase300 },
  contact: { margin: 0 },
  mockNote: { margin: 0, fontSize: tokens.fontSizeBase300, marginBottom: tokens.spacingVerticalS },
});

/** The message that tells the person what to do when their sponsor is not listed. */
function ContactMessage({ contact }: { contact: { name: string; email: string } | null | undefined }) {
  const styles = useStyles();
  const lead = 'Only sponsors on the approved list can be chosen. To have your sponsor added, contact ';
  const tail = ' You cannot send this request until your sponsor is on the list. Your answers are saved, so you can come back and finish later.';
  return contact ? (
    <p className={styles.contact}>
      {`${lead}${contact.name} at `}
      <a href={`mailto:${contact.email}`}>{contact.email}</a>
      {`.${tail}`}
    </p>
  ) : (
    <p className={styles.contact}>{`${lead}the intake team.${tail}`}</p>
  );
}

function ApprovedSponsorField({ question, value, onChange, onBlur, required, error, status, anchorId }: FieldControlProps) {
  const styles = useStyles();
  const widths = useFieldWidths();
  const uid = useId();
  const { source } = useSponsorContext();
  const query = useApprovedSponsors(source);
  const person = asPerson(value);
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const rootRef = useRef<HTMLDivElement>(null);
  const refocus = useRef(false);
  const refocusChange = useRef(false);

  // Focus follows the person's own choose, change or remove, so it never falls to the page body when the
  // box and the chip swap places (WCAG 2.4.3). Choosing lands on Change, the control that undoes it.
  useEffect(() => {
    if (refocus.current && rootRef.current) {
      refocus.current = false;
      rootRef.current.querySelector('input')?.focus();
    }
    if (refocusChange.current && rootRef.current) {
      refocusChange.current = false;
      rootRef.current.querySelector<HTMLElement>('[data-sponsor-change]')?.focus();
    }
  });

  const items = query.data?.items ?? [];
  const typed = text.trim();
  const shown = typed === '' ? items : items.filter((s) => matches(s, typed));
  const noMatch = items.length > 0 && typed !== '' && shown.length === 0;
  const readOnly = useFieldsReadOnly();
  const listOpen = open && shown.length > 0 && !readOnly;
  const noneYet = query.isSuccess && items.length === 0;

  const choose = (s: SponsorOptionDto): void => {
    onChange({ sponsorId: s.id, displayName: s.name, mail: s.email, title: s.title, department: s.department });
    setText('');
    setOpen(false);
    setActive(-1);
    refocusChange.current = true;
  };
  const clear = (): void => {
    onChange(undefined);
    setText('');
    setOpen(false);
    setActive(-1);
    refocus.current = true;
  };
  const showAll = (): void => {
    setText('');
    setOpen(true);
    setActive(-1);
    refocus.current = true;
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (readOnly) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (shown.length === 0) return;
      if (!listOpen) {
        setOpen(true);
        setActive(e.altKey ? -1 : 0);
      } else if (!e.altKey) {
        setActive((i) => (i + 1) % shown.length);
      }
    } else if (e.key === 'ArrowUp' && listOpen) {
      e.preventDefault();
      setActive((i) => (i <= 0 ? shown.length - 1 : i - 1));
    } else if (e.key === 'Enter' && listOpen && active >= 0 && shown[active]) {
      e.preventDefault();
      choose(shown[active]);
    } else if (e.key === 'Escape') {
      if (listOpen) {
        e.preventDefault();
        setOpen(false);
        setActive(-1);
      } else if (text !== '') {
        e.preventDefault();
        setText('');
      }
    }
  };

  let announcement = '';
  if (query.isPending) announcement = 'Loading the approved sponsors…';
  else if (query.isError) announcement = 'The sponsor list could not be loaded.';
  else if (noneYet) announcement = 'There are no approved sponsors yet.';
  else if (noMatch) announcement = `No approved sponsor matches “${typed}”. Check the spelling, or try their title or department.`;
  else if (listOpen && typed === '') announcement = shown.length === 1 ? '1 approved sponsor.' : `${shown.length} approved sponsors. Type to narrow the list.`;
  else if (listOpen) announcement = shown.length === 1 ? '1 sponsor matches.' : `${shown.length} sponsors match.`;

  const noLongerApproved = person?.sponsorId !== undefined && query.isSuccess && !items.some((s) => s.id === person.sponsorId);
  const contactOpen = noMatch || noneYet;

  return (
    <AppFieldFrame question={question} required={required} error={error} status={status} anchorId={anchorId} grouped>
      {(a) => (
        <div ref={rootRef} role="group" aria-labelledby={a.labelId} aria-describedby={a.describedBy} className={styles.root}>
          {person ? (
            <div className={styles.row}>
              <span className={styles.chip}>
                <span>{chipText(person)}</span>
                <AppButton variant="ghost" size="small" icon={<Dismiss16Regular />} aria-label={`Remove ${person.displayName}`} disabledFocusable={readOnly} onClick={clear} />
              </span>
              <AppButton data-sponsor-change variant="ghost" disabledFocusable={readOnly} onClick={clear}>
                Change
              </AppButton>
              {noLongerApproved ? <span className={styles.marker}>No longer an approved sponsor</span> : null}
              {person.sponsorId === undefined && person.manual ? <span className={styles.marker}>{`(${NOT_CHECKED})`}</span> : null}
            </div>
          ) : (
            <>
              {query.isSuccess && items.length > 0 ? (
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
                    value={text}
                    onChange={(_, d) => {
                      setText(d.value);
                      setOpen(true);
                      setActive(-1);
                    }}
                    onKeyDown={onKeyDown}
                    onBlur={() => {
                      setOpen(false);
                      setActive(-1);
                      onBlur?.();
                    }}
                  />
                  <div id={`${uid}-hint`} className={styles.note}>
                    {SPONSOR_HINT}
                  </div>
                </>
              ) : null}
              <div role="status" aria-live="polite" className={styles.note}>
                {announcement}
              </div>
              {listOpen ? (
                <ul id={`${uid}-list`} role="listbox" aria-label="Approved sponsors" className={styles.list}>
                  {shown.map((s, i) => (
                    <li
                      key={s.id}
                      id={`${uid}-opt-${i}`}
                      role="option"
                      aria-selected={i === active}
                      aria-label={`${s.name}, ${s.title}, ${s.department}, ${s.email}`}
                      className={mergeClasses(styles.option, i === active && styles.active)}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => choose(s)}
                    >
                      <span>{s.name}</span>
                      <span className={styles.detail}>{optionLine(s)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <span id={`${uid}-list`} hidden />
              )}
              {query.isError ? (
                <div className={styles.note}>
                  <div>Your answers are saved. You can come back and choose a sponsor later.</div>
                  <AppButton variant="ghost" onClick={() => void query.refetch()}>
                    Try again
                  </AppButton>
                </div>
              ) : null}
              {query.isSuccess && items.length > 0 ? (
                <div>
                  <AppButton variant="ghost" disabledFocusable={readOnly} onClick={showAll}>
                    Show all approved sponsors
                  </AppButton>
                </div>
              ) : null}
              {query.isSuccess ? (
                <AppDisclosure key={contactOpen ? 'open' : 'closed'} title="My sponsor is not on the list" defaultOpen={contactOpen}>
                  <ContactMessage contact={query.data.contact} />
                </AppDisclosure>
              ) : null}
            </>
          )}
        </div>
      )}
    </AppFieldFrame>
  );
}

export function AppSponsorField(props: FieldControlProps) {
  const styles = useStyles();
  const { directoryForTesting } = useSponsorContext();
  if (directoryForTesting) {
    return (
      <div>
        <p className={styles.mockNote}>{SPONSOR_MOCK_NOTE}</p>
        <AppPersonField {...props} />
      </div>
    );
  }
  return <ApprovedSponsorField {...props} />;
}
