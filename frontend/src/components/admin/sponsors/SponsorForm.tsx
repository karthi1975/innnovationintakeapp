/**
 * SponsorForm: add a sponsor or edit one (ARCH-approved-sponsors 3.9). Four text boxes and the status, "Save sponsor"
 * and "Cancel". Every refusal is written beside the box it is about, in the words of the design, and focus moves to
 * the first box that needs attention. A duplicate email (409 `DUPLICATE_EMAIL`) names the other sponsor. A stale
 * version (409 `CONFLICT`) is handed to the screen, which shows the warning and the other person's version.
 * Edit mode also holds the history, fetched only when "Changes to ‹name›" is opened.
 *
 * HCI: Feedback (errors beside the box, focus on the first), Constraints (no delete; a status, not a button),
 * Tolerance (nothing is lost on a refusal), Synthesizability (the history of who changed what and when).
 */
import { Field, Input, Spinner, makeStyles } from '@fluentui/react-components';
import type { AdminSponsorDto, CreateSponsorRequest, SponsorHistoryItemDto } from '@intake/shared/api/sponsors';
import { useEffect, useId, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ADMIN_SPONSORS_QUERY_KEY, useCreateSponsor, useSponsorHistory, useUpdateSponsor } from '../../../hooks/queries/useSponsors.ts';
import { toApiFailure } from '../../../services/submissionService.ts';
import { brand } from '../../../theme/colors.ts';
import { density, textStyle } from '../../../theme/density.ts';
import { AppButton, AppDisclosure, AppMessageBar, AppRadioGroup } from '../../common/index.ts';
import { AppPanel, isAnswerLost, LostNotice, useReadAgain } from '../../reviewer/index.ts';
import { dayWords } from '../../common/dates.ts';

const MAX_TEXT = 120;
const MAX_EMAIL = 254;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const ACTIVE_LABEL = 'Active: submitters can choose this sponsor';
/** What is said when a sponsor was made inactive: here, and on the sponsors page's quick button. */
export const inactiveNote = (name: string): string => `${name} is now inactive. Drafts that name them cannot be sent until another sponsor is chosen.`;

export const INACTIVE_LABEL = 'Inactive: stays on requests that already name this sponsor, but cannot be chosen';

/** "March 2, 2026". The one date shape of this screen. */
export function formatDay(iso: string): string {
  return dayWords(iso, { year: 'always' }) || iso;
}

type FieldKey = 'name' | 'email' | 'department' | 'title';
const FIELDS = ['name', 'email', 'department', 'title'] as const;
const savedOf = (s: AdminSponsorDto | null): Record<FieldKey, string> => ({ name: s?.name ?? '', email: s?.email ?? '', department: s?.department ?? '', title: s?.title ?? '' });
type Errors = Partial<Record<FieldKey, string>>;

const EMPTY: Record<FieldKey, string> = {
  name: "Enter the sponsor's name.",
  email: 'Enter a work email, for example name@example.org.',
  department: 'Enter the department.',
  title: 'Enter the title.',
};
const TOO_LONG = 'Use 120 characters or fewer.';

function validate(v: Record<FieldKey, string>): Errors {
  const errors: Errors = {};
  for (const k of ['name', 'department', 'title'] as const) {
    const t = v[k].trim();
    if (t === '') errors[k] = EMPTY[k];
    else if (t.length > MAX_TEXT) errors[k] = TOO_LONG;
  }
  const email = v.email.trim();
  if (!EMAIL.test(email) || email.length > MAX_EMAIL) errors.email = EMPTY.email;
  return errors;
}

const useStyles = makeStyles({
  form: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field, maxWidth: density.width.form },
  actions: { display: 'flex', columnGap: density.gap.inline },
  note: { ...textStyle.small, color: brand.slateGray, margin: 0 },
  list: { margin: 0, paddingLeft: density.pad.cardH, display: 'flex', flexDirection: 'column', rowGap: density.gap.tight, ...textStyle.body },
});

const FIELD_WORD: Record<string, string> = { name: 'name', email: 'work email', department: 'department', title: 'title' };

/** One line of the history, in the words of the design. */
export function historyLine(item: SponsorHistoryItemDto): string {
  const when = formatDay(item.at);
  switch (item.kind) {
    case 'added':
      return `Added by ${item.byName}, ${when}`;
    case 'changed':
      return `Changed ${item.fields.map((f) => FIELD_WORD[f] ?? f).join(', ')} by ${item.byName}, ${when}`;
    case 'deactivated':
      return `Made inactive by ${item.byName}, ${when}`;
    case 'reactivated':
      return `Made active again by ${item.byName}, ${when}`;
  }
}

function History({ sponsor }: { sponsor: AdminSponsorDto }) {
  const styles = useStyles();
  const [opened, setOpened] = useState(false);
  const history = useSponsorHistory(opened ? sponsor.id : undefined);
  return (
    <AppDisclosure title={`Changes to ${sponsor.name}`} onToggle={(o) => o && setOpened(true)}>
      {history.isPending && opened ? <Spinner size="tiny" label="Loading the changes…" labelPosition="after" /> : null}
      {history.isError ? <p className={styles.note}>{`We could not load the changes. ${toApiFailure(history.error).message}`}</p> : null}
      {history.isSuccess ? (
        <ul className={styles.list}>
          {history.data.items.map((item, i) => (
            <li key={`${item.at}-${item.kind}-${i}`}>{historyLine(item)}</li>
          ))}
        </ul>
      ) : null}
    </AppDisclosure>
  );
}

export interface SponsorFormProps {
  /** The sponsor being edited, or null to add one. */
  sponsor: AdminSponsorDto | null;
  /** Every sponsor, to name the other one when an email is already taken. */
  others: readonly AdminSponsorDto[];
  /** Saved: the polite message to say. */
  onDone: (message: string) => void;
  onCancel: () => void;
  /** The version was stale: the screen shows the warning and loads the other person's version. */
  onConflict: () => void;
}

export function SponsorForm({ sponsor, others, onDone, onCancel, onConflict }: SponsorFormProps) {
  const styles = useStyles();
  const create = useCreateSponsor();
  const update = useUpdateSponsor();
  const formRef = useRef<HTMLFormElement>(null);
  const savingId = useId();
  const qc = useQueryClient();
  const again = useReadAgain();
  const [lost, setLost] = useState(false);
  const [values, setValues] = useState<Record<FieldKey, string>>({
    name: sponsor?.name ?? '',
    email: sponsor?.email ?? '',
    department: sponsor?.department ?? '',
    title: sponsor?.title ?? '',
  });
  const [active, setActive] = useState(sponsor?.active ?? true);
  // What each box showed when typing began. When the saved sponsor changes (someone else, or a conflict answer),
  // boxes nobody typed in follow it; typed words stay, the saved text is shown beside them, and saving replaces it.
  const [start, setStart] = useState<Record<FieldKey, string>>(() => savedOf(sponsor));
  const [startActive, setStartActive] = useState(sponsor?.active ?? true);
  const [seenVersion, setSeenVersion] = useState(sponsor?.version);
  if (sponsor && sponsor.version !== seenVersion) {
    setSeenVersion(sponsor.version);
    const now = savedOf(sponsor);
    const nextValues = { ...values };
    const nextStart = { ...start };
    for (const k of FIELDS) {
      if (values[k].trim() === start[k] || values[k].trim() === now[k]) {
        nextValues[k] = now[k];
        nextStart[k] = now[k];
      }
    }
    setValues(nextValues);
    setStart(nextStart);
    if (active === startActive || active === sponsor.active) {
      setActive(sponsor.active);
      setStartActive(sponsor.active);
    }
  }
  const nowSaved = savedOf(sponsor);
  const underKeys = sponsor ? FIELDS.filter((k) => start[k] !== nowSaved[k] && values[k].trim() !== nowSaved[k]) : [];
  const activeUnder = sponsor !== null && startActive !== sponsor.active && active !== sponsor.active;
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  const saving = create.isPending || update.isPending;

  useEffect(() => {
    if (focusTick > 0) formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [focusTick]);

  const refuse = (next: Errors): void => {
    setErrors(next);
    setFocusTick((t) => t + 1);
  };

  const submit = (): void => {
    if (saving) return;
    const found = validate(values);
    setFailure(null);
    setLost(false);
    if (Object.keys(found).length > 0) {
      refuse(found);
      return;
    }
    setErrors({});
    const body: CreateSponsorRequest = {
      name: values.name.trim(),
      email: values.email.trim(),
      department: values.department.trim(),
      title: values.title.trim(),
      active,
    };
    const onError = (error: unknown): void => {
      // The answer was lost: it is not known whether the sponsor was saved, so it is not said that it was not.
      if (isAnswerLost(error)) {
        setLost(true);
        return;
      }
      const f = toApiFailure(error);
      const code: string | undefined = f.code;
      if (code === 'DUPLICATE_EMAIL') {
        const other = others.find((s) => s.id !== sponsor?.id && s.email.toLowerCase() === body.email.toLowerCase());
        refuse({ email: other ? `${body.email} is already used by ${other.name}. Each sponsor needs a different email.` : f.message });
        return;
      }
      if (code === 'CONFLICT' && sponsor) {
        onConflict();
        return;
      }
      const fields = f.error?.fieldErrors ?? {};
      const mapped: Errors = {};
      for (const k of ['name', 'email', 'department', 'title'] as const) if (fields[k]?.length) mapped[k] = EMPTY[k];
      if (Object.keys(mapped).length > 0) {
        refuse(mapped);
        return;
      }
      setFailure(f.message);
    };
    // `mutateAsync`, not `mutate`'s callbacks: the refreshed list gives this form a new key, and a remounted form
    // would never hear the callbacks of the save that caused it.
    if (sponsor) {
      update.mutateAsync({ sponsorId: sponsor.id, body: { ...body, expectedVersion: sponsor.version } }).then((saved) => {
        if (sponsor.active && !saved.active) onDone(inactiveNote(saved.name));
        else if (!sponsor.active && saved.active) onDone(`${saved.name} is active again.`);
        else onDone(`${saved.name} saved.`);
      }, onError);
    } else {
      create.mutateAsync(body).then((saved) => onDone(`${saved.name} added.`), onError);
    }
  };

  const set = (k: FieldKey) => (value: string) => {
    setValues((v) => ({ ...v, [k]: value }));
    setErrors((e) => ({ ...e, [k]: undefined }));
  };
  const v = (k: FieldKey) =>
    errors[k]
      ? ({ validationState: 'error', validationMessage: errors[k] } as const)
      : underKeys.includes(k)
        ? ({
            validationState: 'warning',
            validationMessage: `Someone else changed this to “${nowSaved[k]}” while you were typing. Your words are kept. Save sponsor replaces it with yours.`,
          } as const)
        : ({ validationState: 'none' } as const);

  return (
    <AppPanel title={sponsor ? `Edit ${sponsor.name}` : 'Add a sponsor'} headingLevel={2}>
      <form
        ref={formRef}
        className={styles.form}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        noValidate
      >
        <Field label="Name" required {...v('name')}>
          <Input value={values.name} onChange={(_, d) => set('name')(d.value)} autoComplete="off" />
        </Field>
        <Field label="Work email" required hint="Each sponsor needs a different email." {...v('email')}>
          <Input type="email" value={values.email} onChange={(_, d) => set('email')(d.value)} autoComplete="off" />
        </Field>
        <Field label="Department" required {...v('department')}>
          <Input value={values.department} onChange={(_, d) => set('department')(d.value)} autoComplete="off" />
        </Field>
        <Field label="Title" required {...v('title')}>
          <Input value={values.title} onChange={(_, d) => set('title')(d.value)} autoComplete="off" />
        </Field>
        <AppRadioGroup
          label="Status"
          value={active ? 'active' : 'inactive'}
          onChange={(value) => setActive(value === 'active')}
          options={[
            { value: 'active', label: ACTIVE_LABEL },
            { value: 'inactive', label: INACTIVE_LABEL },
          ]}
        />
        {activeUnder ? (
          <p role="status" className={styles.note}>
            Someone else set this sponsor to {sponsor?.active ? 'active' : 'inactive'} while you were choosing. Your choice is kept. Save sponsor replaces theirs with yours.
          </p>
        ) : null}
        {lost ? (
          <LostNotice
            state={again.state}
            onReload={() =>
              void again.run().then((ok) => {
                if (!ok) return;
                setLost(false);
                // A new sponsor that is in the list now was added: say so and close, rather than offer a second add that would be refused.
                const made = sponsor
                  ? undefined
                  : qc.getQueryData<{ items: AdminSponsorDto[] }>(ADMIN_SPONSORS_QUERY_KEY)?.items.find((s) => s.email.toLowerCase() === values.email.trim().toLowerCase());
                if (made) onDone(`${made.name} added.`);
              })
            }
          />
        ) : null}
        {failure ? (
          <div role="alert">
            <AppMessageBar intent="error" title="The sponsor was not saved.">
              {failure}
            </AppMessageBar>
          </div>
        ) : null}
        <div className={styles.actions}>
          <AppButton type="submit" variant="primary" disabledFocusable={saving || lost} aria-describedby={saving ? savingId : undefined}>
            Save sponsor
          </AppButton>
          <AppButton variant="ghost" onClick={onCancel}>
            Cancel
          </AppButton>
        </div>
        {saving ? (
          <p id={savingId} className={styles.note}>
            Saving the sponsor…
          </p>
        ) : null}
        {sponsor ? <History sponsor={sponsor} /> : null}
      </form>
    </AppPanel>
  );
}
