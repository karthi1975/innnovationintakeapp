/**
 * AppExternalFormTracker: a form kept in another system (ARCH-door-requirements 4.4). Three parts:
 *  1. the way in: a link that opens only when it is https, or "Form link not set yet" with who to ask;
 *  2. the copy panel: the outside form's wording beside the app's own answers, with Copy for each value and
 *     Copy all, so nobody retypes (HCI Memory and load, Mapping). Values are read only text;
 *  3. the tracker: the status from a closed list, the outside reference, a link to the request there and notes.
 * A save the person may not make says why, in the server's words (Constraints).
 */
import { Field, Input, Textarea, makeStyles, tokens } from '@fluentui/react-components';
import type { DoorRequirementView, UpdateExternalFormRequest } from '@intake/shared/api/doors';
import type { SubmitterDoorRequirement } from '@intake/shared/api/types';
import type { AnswerValue, Question, QuestionId } from '@intake/shared/definitions/types';
import { formatAnswerText } from '@intake/shared/engine/doors/index';
import { useEffect, useRef, useState } from 'react';
import { toApiFailure } from '../../services/submissionService.ts';
import { brand } from '../../theme/colors.ts';
import { action } from '../../theme/semantic.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppButton, AppMessageBar, AppRadioGroup } from '../common/index.ts';
import { border, pad, radius } from '../common/styles.ts';
import { isAnswerLost, LOST_TEXT, usePanelDoubt } from '../reviewer/answerLost.ts';
import { PanelProblem } from '../reviewer/LostNotice.tsx';
import { formatWhen } from '../submission/format.ts';
import { AppContacts } from './AppContacts.tsx';
import { AppSampleSetup } from './AppSampleSetup.tsx';
import { whyNot } from './doorWords.ts';

export interface AppExternalFormTrackerProps {
  requirement: DoorRequirementView;
  form: Extract<SubmitterDoorRequirement, { kind: 'externalForm' }>;
  /** Every question the carry-over rows read, and the effective answers to them. */
  questions: readonly Question[];
  answers: Readonly<Record<QuestionId, AnswerValue | undefined>>;
  /** `expectedVersion` is the requirement version the fields were filled from. */
  onSave: (body: Omit<UpdateExternalFormRequest, 'expectedVersion'>, expectedVersion: number) => Promise<void>;
  describeError?: ((error: unknown) => string) | undefined;
}

export const NOT_ANSWERED = 'Not answered in this request';
const HTTPS = /^https:\/\/\S+$/i;

const useStyles = makeStyles({
  root: {
    ...textStyle.body,
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.section,
    minWidth: 0,
  },
  block: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.inline,
  },
  h: { margin: 0, ...textStyle.labelDense },
  link: {
    color: action.quiet,
    fontWeight: tokens.fontWeightSemibold,
    textDecorationLine: 'underline',
  },
  muted: { color: brand.slateGray },
  rows: {
    margin: 0,
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.inline,
  },
  row: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: density.gap.inline,
    ...border(brand.saltFlat),
    ...radius(tokens.borderRadiusMedium),
    ...pad(density.gap.tight, density.pad.rowH),
  },
  rowText: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.tight,
    flexGrow: 1,
    minWidth: 0,
  },
  value: { margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
  note: { ...textStyle.small, color: brand.slateGray },
  actions: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: density.gap.inline,
  },
});

export function AppExternalFormTracker({ requirement, form, questions, answers, onSave, describeError }: AppExternalFormTrackerProps) {
  const styles = useStyles();
  const sample = requirement.sampleSetup === true;
  const byId = new Map(questions.map((q) => [q.id, q] as const));
  const current = requirement.externalForm;
  const [statusId, setStatusId] = useState<string | undefined>(current?.statusId);
  const [reference, setReference] = useState(current?.reference ?? '');
  const [link, setLink] = useState(current?.link ?? '');
  const [notes, setNotes] = useState(current?.notes ?? '');
  const [problem, setProblem] = useState<string | null>(null);
  const doubt = usePanelDoubt(problem);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copyNote, setCopyNote] = useState('');
  // The version the fields were filled from, whether the person changed them, and whether a save met a newer version.
  const [filledFrom, setFilledFrom] = useState(requirement.version);
  const [touched, setTouched] = useState(false);
  const [stale, setStale] = useState<number | undefined>(undefined);
  // Counts the person's edits, and the newest version the page has read: a save that ends compares them with what they were when it began.
  const edits = useRef(0);
  const readVersion = useRef(requirement.version);
  useEffect(() => {
    readVersion.current = requirement.version;
  }, [requirement.version]);
  const adoptTheirs = (): void => {
    setStatusId(requirement.externalForm?.statusId);
    setReference(requirement.externalForm?.reference ?? '');
    setLink(requirement.externalForm?.link ?? '');
    setNotes(requirement.externalForm?.notes ?? '');
    setFilledFrom(requirement.version);
    setTouched(false);
    setStale(undefined);
  };
  // A newer version is shown in the fields when nothing was typed. When the person typed, their text stays, and a save that met the
  // newer version shows both (below) for them to choose.
  if (requirement.version !== filledFrom && !touched) adoptTheirs();
  const inConflict = touched && stale !== undefined && requirement.version !== filledFrom;

  const theirsText = [
    form.statusOptions.find((o) => o.id === current?.statusId)?.label ?? current?.statusId,
    current?.reference ? `${form.referenceLabel} ${current.reference}` : undefined,
    current?.link ? `link ${current.link}` : undefined,
    current?.notes ? `notes “${current.notes}”` : undefined,
  ]
    .filter((x): x is string => x !== undefined && x !== '')
    .join(', ');

  const rows = form.carryOver.map((row) => {
    const parts = row.from.flatMap((id) => {
      const q = byId.get(id);
      const text = q ? formatAnswerText(q, answers[id]) : '';
      return text === '' ? [] : [text];
    });
    return { label: row.externalLabel, note: row.note, text: parts.join('\n') };
  });
  const formLink = form.formUrl !== null && HTTPS.test(form.formUrl) ? form.formUrl : null;
  const why = whyNot('updateExternalForm', requirement.actions.updateExternalForm);
  const locked = requirement.actions.updateExternalForm?.allowed !== true;

  const copy = async (text: string, what: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text);
      setCopyNote(`Copied: ${what}`);
    } catch {
      setCopyNote('Could not copy. Select the text and copy it yourself.');
    }
  };

  const save = async (): Promise<void> => {
    setSaved(false);
    if (statusId === undefined) return setProblem('Choose a status.');
    if (link.trim() !== '' && !HTTPS.test(link.trim())) return setProblem('The link must start with https://');
    setProblem(null);
    setBusy(true);
    const editsAtStart = edits.current;
    const sentFrom = filledFrom;
    try {
      await onSave(
        {
          statusId,
          ...(reference.trim() ? { reference: reference.trim() } : {}),
          ...(link.trim() ? { link: link.trim() } : {}),
          ...(notes.trim() ? { notes: notes.trim() } : {}),
        },
        filledFrom,
      );
      if (edits.current === editsAtStart) {
        setSaved(true);
        // What was just saved is what the page now holds: its new version is the one the fields are filled from.
        setTouched(false);
      } else {
        // Typed while the save ran: that text is not saved, so it stays. This save made the version after the one it was sent with, and
        // the fields now stand on that one (the person does not conflict with themselves). If the page has read an even newer
        // version, it is someone else's: the choice is shown instead of overwriting it.
        setFilledFrom(sentFrom + 1);
        if (readVersion.current > sentFrom + 1) setStale(sentFrom + 1);
      }
    } catch (error) {
      if (toApiFailure(error).code === 'CONFLICT') setStale(filledFrom);
      setProblem(isAnswerLost(error) ? LOST_TEXT : describeError ? describeError(error) : error instanceof Error ? error.message : 'That did not work. Nothing was changed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.root}>
      <div className={styles.block}>
        <p className={styles.h}>{`${form.system}, owned by ${form.formOwner}`}</p>
        {sample ? <AppSampleSetup openQuestions={requirement.openQuestions} /> : null}
        {formLink ? (
          <a className={styles.link} href={formLink} target="_blank" rel="noopener noreferrer">
            {`Open the ${form.system} form (opens in a new tab)`}
          </a>
        ) : (
          <>
            <span>Form link not set yet</span>
            <AppContacts label="Form owner" contacts={[form.ownerContact]} sample={sample} />
          </>
        )}
        {form.helpContact ? <AppContacts label="Help" contacts={[form.helpContact]} sample={sample} /> : null}
      </div>

      {rows.length > 0 ? (
        <section className={styles.block} aria-label="Answers to copy into the form">
          <p className={styles.h}>Answers to copy into the form</p>
          <ul className={styles.rows} style={{ paddingLeft: 0, listStyleType: 'none' }}>
            {rows.map((r) => (
              <li key={r.label} className={styles.row}>
                <div className={styles.rowText}>
                  <span>{r.label}</span>
                  <p className={styles.value}>{r.text === '' ? NOT_ANSWERED : r.text}</p>
                  {r.note ? <span className={styles.note}>{r.note}</span> : null}
                </div>
                {r.text === '' ? null : (
                  <AppButton variant="secondary" aria-label={`Copy: ${r.label}`} onClick={() => void copy(r.text, r.label)}>
                    Copy
                  </AppButton>
                )}
              </li>
            ))}
          </ul>
          <div className={styles.actions}>
            <AppButton
              variant="secondary"
              disabledFocusable={rows.every((r) => r.text === '')}
              onClick={() =>
                void copy(
                  rows
                    .filter((r) => r.text !== '')
                    .map((r) => `${r.label}: ${r.text}`)
                    .join('\n'),
                  'all answers',
                )
              }
            >
              Copy all
            </AppButton>
          </div>
          <div role="status" aria-live="polite" className={styles.note}>
            {copyNote}
          </div>
        </section>
      ) : null}

      <section className={styles.block} aria-label="Where it stands">
        <p className={styles.h}>Where it stands</p>
        {current ? (
          <p
            style={{ margin: 0 }}
          >{`Now: ${form.statusOptions.find((o) => o.id === current.statusId)?.label ?? current.statusId}. Set by ${current.by}, ${formatWhen(current.at)}.`}</p>
        ) : (
          <p style={{ margin: 0 }}>Not recorded yet.</p>
        )}
        {why ? <p className={styles.muted}>{why}</p> : null}
        <fieldset
          disabled={locked}
          style={{
            border: 0,
            padding: 0,
            margin: 0,
            display: 'flex',
            flexDirection: 'column',
            rowGap: tokens.spacingVerticalM,
          }}
        >
          <AppRadioGroup
            label="Status"
            options={form.statusOptions.map((o) => ({
              value: o.id,
              label: o.label,
            }))}
            value={statusId}
            onChange={(v) => {
              setTouched(true);
              edits.current += 1;
              setStatusId(v);
            }}
          />
          <Field label={form.referenceLabel} hint="At most 40 characters">
            <Input value={reference} maxLength={40} onChange={(_, d) => {
                setTouched(true);
              edits.current += 1;
                setReference(d.value);
              }} />
          </Field>
          <Field label="Link to your request in that system" hint="Starts with https://">
            <Input value={link} onChange={(_, d) => {
                setTouched(true);
              edits.current += 1;
                setLink(d.value);
              }} />
          </Field>
          <Field label="Notes">
            <Textarea value={notes} maxLength={1000} resize="vertical" onChange={(_, d) => {
                setTouched(true);
              edits.current += 1;
                setNotes(d.value);
              }} />
          </Field>
        </fieldset>
        {inConflict ? (
          <div role="alert">
            <AppMessageBar intent="warning" title="Someone else saved this form while you were typing.">
              <p style={{ margin: 0 }}>{`Their values: ${theirsText}. Yours are still in the boxes above.`}</p>
              <div className={styles.actions}>
                <AppButton variant="secondary" onClick={adoptTheirs}>
                  Use theirs
                </AppButton>
                <AppButton
                  variant="secondary"
                  onClick={() => {
                    setFilledFrom(requirement.version);
                    setStale(undefined);
                    setProblem(null);
                  }}
                >
                  Keep mine
                </AppButton>
              </div>
            </AppMessageBar>
          </div>
        ) : null}
        <PanelProblem problem={problem} notDone="Not saved." intent="error" what="saved" onClear={() => setProblem(null)} />
        <div className={styles.actions}>
          <AppButton variant="primary" disabledFocusable={locked || busy || inConflict || doubt} onClick={() => void save()}>
            Save status
          </AppButton>
          <span role="status" aria-live="polite">
            {saved ? 'Saved.' : ''}
          </span>
        </div>
      </section>
    </div>
  );
}
