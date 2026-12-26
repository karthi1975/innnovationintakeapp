/**
 * PublishStep: the plan for a publish, in place of the form in the middle pane (no dialog that hides the draft). It says how many changes it
 * publishes, that new requests use the next version, that requests already started keep theirs and that it cannot be edited or deleted
 * afterwards; it lists the warnings that must be ticked and takes a note. The note and the tick live in the page, so closing the step and
 * opening it again keeps them. A refusal (errors, a draft that moved, warnings not ticked) is said in words and nothing was published. When the
 * answer is lost (no connection, a fault) it says it could not tell, and no second publish is possible until the draft and the versions were read again.
 */
import { Checkbox, Field, Textarea, makeStyles } from '@fluentui/react-components';
import type { PublishRequest, PublishResponse } from '@intake/shared/api/admin';
import type { DefinitionDiff } from '@intake/shared/engine/diff/index';
import type { LintIssue } from '@intake/shared/lint/index';
import { useEffect, useId, useRef, useState } from 'react';
import { toApiFailure } from '../../services/submissionService.ts';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppButton, AppDisclosure, AppMessageBar } from '../common/index.ts';
import { isAnswerLost } from '../reviewer/answerLost.ts';
import { LostNotice } from '../reviewer/LostNotice.tsx';
import type { Moved } from './draftEditor.ts';
import { entrySentence, issueSentence } from './editorModel.ts';

/** What reading again after a lost answer found: this person's version, another administrator's version with that number, no such version, or nothing read. */
export type Settled = { kind: 'mine' } | { kind: 'other'; version: number; by: string } | { kind: 'none' } | { kind: 'unread' };

/** A finding as one line. When the words already name the thing in quotes, the kind and the internal id are left out: the thing is named once. */
export const lineOf = (i: LintIssue): string => (i.entity && !/["“]/.test(i.message) ? issueSentence(i) : i.message);

export interface PublishNote {
  note: string;
  setNote: (text: string) => void;
  acknowledged: boolean;
  setAcknowledged: (on: boolean) => void;
}

export interface PublishStepProps extends PublishNote {
  typeLabel: string;
  /** The version this publish creates. */
  nextVersion: number;
  revision: number;
  diff: DefinitionDiff | undefined;
  errors: readonly LintIssue[];
  warnings: readonly LintIssue[];
  /** How many items have words that could not be saved. They stop nothing: they are only said. */
  notSaved: number;
  /** Why publishing cannot be done now (an edit not saved, a conflict), said beside the button. */
  blockedText: string | null;
  publish: (body: PublishRequest) => Promise<PublishResponse>;
  onPublished: (res: PublishResponse) => void;
  onCancel: () => void;
  /** It was not published, or the answer was lost: a person who has moved on meanwhile is brought back to read it. */
  onTrouble?: (() => void) | undefined;
  /** The draft moved under us: who did it, and whether this page has it already. */
  movedBy: (since: number, now: number | undefined) => Promise<Moved>;
  /** Read it again. */
  onReload: () => Promise<boolean>;
  /** After a lost answer: read the draft and the versions again, and say what was found: this person's version, another administrator's, no such version, or nothing could be read. */
  onSettle: (version: number) => Promise<Settled>;
}

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field, ...textStyle.body },
  list: { margin: 0, paddingLeft: density.pad.cardH, display: 'flex', flexDirection: 'column', rowGap: density.gap.tight },
  heading: { ...textStyle.heading, margin: 0 },
  line: { margin: 0 },
  note: { ...textStyle.small, color: brand.slateGray, margin: 0 },
  row: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline, rowGap: density.gap.tight },
});

const MOVED: Record<Moved['by'], string> = { me: 'You changed the draft.', other: 'Someone else changed the draft.', unknown: 'The draft is not the same any more.' };
// The server may still be working on the first one. A second is then refused: it names the draft the first one has already moved on.
const NOT_YET = 'It is not published yet. Your note is kept. If you publish again and it was published meanwhile, nothing is published twice.';

type Refusal = { title: string; lines: string[]; stale: boolean };

export function PublishStep(p: PublishStepProps) {
  const styles = useStyles();
  const uid = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const sending = useRef(false);
  // The version this press was for: the page may be read again meanwhile and move on to the next number.
  const sentFor = useRef(p.nextVersion);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [lost, setLost] = useState<'idle' | 'reading' | 'failed' | null>(null);
  const [needAck, setNeedAck] = useState(false);
  const [taken, setTaken] = useState<string | null>(null);
  const entries = p.diff?.entries ?? [];
  const blockedByErrors = p.errors.length > 0;
  const stopped = busy || lost !== null || blockedByErrors || entries.length === 0 || p.blockedText !== null;

  const go = async (): Promise<void> => {
    if (sending.current || stopped) return;
    if (p.warnings.length > 0 && !p.acknowledged) {
      setNeedAck(true);
      return;
    }
    sending.current = true;
    sentFor.current = p.nextVersion;
    setBusy(true);
    setRefusal(null);
    try {
      p.onPublished(
        await p.publish({ baseRevision: p.revision, ...(p.note.trim() ? { notes: p.note.trim() } : {}), ...(p.warnings.length > 0 ? { acknowledgeWarnings: true } : {}) }),
      );
    } catch (error) {
      const f = toApiFailure(error);
      const moved = f.status === 409 && f.code === 'CONFLICT' ? await p.movedBy(p.revision, f.error?.currentVersion) : null;
      sending.current = false;
      setBusy(false);
      p.onTrouble?.();
      if (isAnswerLost(error)) setLost('idle');
      else if (f.status === 422) setRefusal({ title: 'It was not published: the draft has errors.', lines: f.error?.blockedBy ?? [f.message], stale: false });
      else if (moved)
        setRefusal({
          title: 'It was not published: the draft changed after you opened this step.',
          lines: [`${MOVED[moved.by]} ${moved.here ? 'Look' : 'Read it again, look'} at the changes, and publish when you are sure.`],
          stale: !moved.here,
        });
      else if (f.status === 409)
        setRefusal({ title: 'It was not published.', lines: f.error?.blockedBy && f.error.blockedBy.length > 0 ? f.error.blockedBy : [f.message], stale: false });
      else setRefusal({ title: 'It was not published.', lines: [f.message], stale: false });
    }
  };
  const settle = async (): Promise<void> => {
    setLost('reading');
    const found = await p.onSettle(sentFor.current);
    if (found.kind === 'unread') return setLost('failed');
    if (found.kind === 'none') setTaken(NOT_YET);
    if (found.kind === 'other') setTaken(`Version ${found.version} was published by ${found.by}. This one was not published. Your note is kept.`);
    setLost(null);
  };
  const count = `${entries.length} ${entries.length === 1 ? 'change' : 'changes'}`;
  const why = busy ? 'Publishing…' : lost !== null ? 'Reload first.' : p.blockedText;

  return (
    <section className={styles.root} aria-labelledby={`${uid}-h`}>
      <h2 id={`${uid}-h`} ref={heading} tabIndex={-1} className={styles.heading}>{`Publish ${p.typeLabel} version ${p.nextVersion}`}</h2>
      <p className={styles.line}>{`It publishes ${count}. New requests use version ${p.nextVersion}. The requests already started keep theirs.`}</p>
      {p.notSaved > 0 ? <p className={styles.line}>{`${p.notSaved} ${p.notSaved === 1 ? 'item has' : 'items have'} words that are not saved and will not be published.`}</p> : null}
      <AppDisclosure title="What changes" count={entries.length}>
        {entries.length === 0 ? (
          <p>Nothing has changed since the published version.</p>
        ) : (
          <ul className={styles.list}>
            {entries.map((e) => (
              <li key={`${e.kind}-${e.id}-${e.parentId ?? ''}-${e.change}`}>{entrySentence(e)}</li>
            ))}
          </ul>
        )}
      </AppDisclosure>
      {blockedByErrors ? (
        <AppMessageBar intent="error" title={`${p.errors.length} ${p.errors.length === 1 ? 'error blocks' : 'errors block'} publishing. Fix them in Checks first.`}>
          <ul className={styles.list}>
            {p.errors.map((e, i) => (
              <li key={i}>{lineOf(e)}</li>
            ))}
          </ul>
        </AppMessageBar>
      ) : null}
      {p.warnings.length > 0 ? (
        <div role="group" aria-label="Warnings to acknowledge" className={styles.root}>
          <p className={styles.line}>{`${p.warnings.length} ${p.warnings.length === 1 ? 'warning needs' : 'warnings need'} your tick before this is published.`}</p>
          <AppDisclosure title="The warnings" count={p.warnings.length} defaultOpen={p.warnings.length <= 3}>
            <ul className={styles.list}>
              {p.warnings.map((w, i) => (
                <li key={i}>{lineOf(w)}</li>
              ))}
            </ul>
          </AppDisclosure>
          <Checkbox
            label="I have read the warnings and want to publish anyway"
            checked={p.acknowledged}
            onChange={(_, d) => {
              p.setAcknowledged(d.checked === true);
              setNeedAck(false);
            }}
          />
          {needAck ? <p role="alert">Tick the box to say you have read the warnings.</p> : null}
        </div>
      ) : null}
      <Field label="Notes about this version (optional)" hint="Saved with the version and shown in the version history.">
        <Textarea value={p.note} rows={2} resize="vertical" readOnly={busy} onChange={(_, d) => p.setNote(d.value)} />
      </Field>
      <p className={styles.note}>A published version cannot be edited or deleted. To undo a publish, start a new draft and publish again.</p>
      {taken ? (
        <div role="alert">
          <AppMessageBar intent="warning" title={taken} />
        </div>
      ) : null}
      {lost !== null ? <LostNotice what="published" state={lost} onReload={() => void settle()} /> : null}
      {refusal ? (
        <div role="alert">
          <AppMessageBar intent="error" title={refusal.title}>
            <ul className={styles.list}>
              {refusal.lines.map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ul>
            {refusal.stale ? (
              <AppButton
                variant="secondary"
                onClick={() =>
                  void p.onReload().then((ok) => {
                    if (!ok)
                      setRefusal({
                        ...refusal,
                        lines: [...refusal.lines.filter((l) => !l.startsWith('The draft could not be read')), 'The draft could not be read. Nothing was changed. Try again.'],
                      });
                  })
                }
              >
                Read the draft again
              </AppButton>
            ) : null}
          </AppMessageBar>
        </div>
      ) : null}
      <div className={styles.row}>
        <AppButton variant="primary" disabledFocusable={stopped} aria-describedby={why ? `${uid}-why` : undefined} onClick={stopped ? undefined : () => void go()}>
          {`Publish ${p.typeLabel} version ${p.nextVersion}`}
        </AppButton>
        {busy ? null : (
          <AppButton variant="ghost" onClick={p.onCancel}>
            Cancel
          </AppButton>
        )}
        {why ? (
          <p id={`${uid}-why`} className={styles.note}>
            {why}
          </p>
        ) : null}
      </div>
    </section>
  );
}
