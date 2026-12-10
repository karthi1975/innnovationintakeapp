/**
 * PublishDialog: the plan for a publish, written out before the button is pressed. It lists what changes, says what
 * happens to requests already started (they stay on their version, D-28), lists the warnings that must be
 * acknowledged, and takes optional notes. One administrator publishes (D-29). The button names the type and the
 * version. Refusals (errors, a draft that moved, warnings not acknowledged) are shown in the dialog in words.
 *
 * HCI: Tolerance (publishing is shown to be final, with the diff first), Slips vs mistakes (the button names what is
 * published; warnings need a deliberate tick), Gulf of evaluation (what happens to existing requests is said),
 * Learned helplessness (a refusal says why and what to do).
 */
import { Checkbox, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, Field, Textarea, makeStyles } from '@fluentui/react-components';
import type { PublishRequest, PublishResponse } from '@intake/shared/api/admin';
import type { DefinitionDiff } from '@intake/shared/engine/diff/index';
import type { LintIssue } from '@intake/shared/lint/index';
import { useId, useState } from 'react';
import { toApiFailure } from '../../services/submissionService.ts';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppButton, AppMessageBar } from '../common/index.ts';
import { entrySentence } from './editorModel.ts';

export interface PublishDialogProps {
  typeLabel: string;
  /** The version this publish creates. */
  nextVersion: number;
  revision: number;
  diff: DefinitionDiff | undefined;
  errors: readonly LintIssue[];
  warnings: readonly LintIssue[];
  publish: (body: PublishRequest) => Promise<PublishResponse>;
  onPublished: (res: PublishResponse) => void;
  onCancel: () => void;
  /** The draft moved under us: read it again. */
  onReload: () => void;
}

const useStyles = makeStyles({
  content: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field, ...textStyle.body },
  list: { margin: 0, paddingLeft: density.pad.cardH, display: 'flex', flexDirection: 'column', rowGap: density.gap.tight },
  heading: { ...textStyle.heading, margin: 0 },
  note: { ...textStyle.small, color: brand.slateGray, margin: 0 },
});

const sentence = (i: LintIssue): string => (i.entity ? `${i.entity.kind.charAt(0).toUpperCase()}${i.entity.kind.slice(1)} “${i.entity.id}”: ${i.message}` : i.message);

export function PublishDialog({ typeLabel, nextVersion, revision, diff, errors, warnings, publish, onPublished, onCancel, onReload }: PublishDialogProps) {
  const styles = useStyles();
  const uid = useId();
  const [notes, setNotes] = useState('');
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<{ title: string; lines: string[]; stale: boolean } | null>(null);
  const [needAck, setNeedAck] = useState(false);

  const blockedByErrors = errors.length > 0;
  const entries = diff?.entries ?? [];

  const go = async (): Promise<void> => {
    if (busy) return;
    if (warnings.length > 0 && !ack) {
      setNeedAck(true);
      return;
    }
    setBusy(true);
    setRefusal(null);
    try {
      const res = await publish({ baseRevision: revision, ...(notes.trim() ? { notes: notes.trim() } : {}), ...(warnings.length > 0 ? { acknowledgeWarnings: true } : {}) });
      onPublished(res);
    } catch (error) {
      const f = toApiFailure(error);
      setBusy(false);
      if (f.status === 422) setRefusal({ title: 'It was not published: the draft has errors.', lines: f.error?.blockedBy ?? [f.message], stale: false });
      else if (f.status === 409 && f.code === 'CONFLICT') setRefusal({ title: 'It was not published: the draft changed after you opened this window.', lines: ['Someone else changed the draft. Read it again, look at the changes, and publish when you are sure.'], stale: true });
      else if (f.status === 409) setRefusal({ title: 'It was not published.', lines: f.error?.blockedBy && f.error.blockedBy.length > 0 ? f.error.blockedBy : [f.message], stale: false });
      else setRefusal({ title: 'It was not published.', lines: [f.message], stale: false });
    }
  };

  return (
    <Dialog open modalType="alert">
      <DialogSurface aria-describedby={`${uid}-body`}>
        <DialogBody>
          <DialogTitle>{`Publish ${typeLabel} version ${nextVersion}`}</DialogTitle>
          <DialogContent className={styles.content} id={`${uid}-body`}>
            <h3 className={styles.heading}>What changes ({entries.length})</h3>
            {entries.length === 0 ? (
              <p>Nothing has changed since the published version.</p>
            ) : (
              <ul className={styles.list}>
                {entries.map((e) => (
                  <li key={`${e.kind}-${e.id}-${e.parentId ?? ''}-${e.change}`}>{entrySentence(e)}</li>
                ))}
              </ul>
            )}
            <h3 className={styles.heading}>Who is affected</h3>
            <p>
              Requests started after you publish use version {nextVersion}. Requests already started stay on the version they started with, and nothing in them changes.
            </p>

            {blockedByErrors ? (
              <AppMessageBar intent="error" title={`${errors.length} ${errors.length === 1 ? 'error blocks' : 'errors block'} publishing. Fix them in Checks first.`}>
                <ul className={styles.list}>
                  {errors.map((e, i) => (
                    <li key={i}>{sentence(e)}</li>
                  ))}
                </ul>
              </AppMessageBar>
            ) : null}

            {warnings.length > 0 ? (
              <div role="group" aria-label="Warnings to acknowledge">
                <h3 className={styles.heading}>Warnings ({warnings.length})</h3>
                <ul className={styles.list}>
                  {warnings.map((w, i) => (
                    <li key={i}>{sentence(w)}</li>
                  ))}
                </ul>
                <Checkbox
                  label="I have read the warnings and want to publish anyway"
                  checked={ack}
                  onChange={(_, d) => {
                    setAck(d.checked === true);
                    setNeedAck(false);
                  }}
                />
                {needAck ? <p role="alert">Tick the box to say you have read the warnings.</p> : null}
              </div>
            ) : null}

            <Field label="Notes about this version (optional)" hint="Saved with the version and shown in the version history.">
              <Textarea value={notes} rows={2} resize="vertical" onChange={(_, d) => setNotes(d.value)} />
            </Field>
            <p className={styles.note}>A published version cannot be edited or deleted. To undo a publish, start a new draft and publish again.</p>

            {refusal ? (
              <div role="alert">
                <AppMessageBar intent="error" title={refusal.title}>
                  <ul className={styles.list}>
                    {refusal.lines.map((l, i) => (
                      <li key={i}>{l}</li>
                    ))}
                  </ul>
                  {refusal.stale ? (
                    <AppButton variant="secondary" onClick={onReload}>
                      Read the draft again
                    </AppButton>
                  ) : null}
                </AppMessageBar>
              </div>
            ) : null}
          </DialogContent>
          <DialogActions>
            <AppButton variant="secondary" onClick={onCancel}>
              Cancel
            </AppButton>
            <AppButton variant="primary" disabledFocusable={busy || blockedByErrors || entries.length === 0} aria-describedby={blockedByErrors ? undefined : undefined} onClick={busy || blockedByErrors || entries.length === 0 ? undefined : () => void go()}>
              {`Publish ${typeLabel} version ${nextVersion}`}
            </AppButton>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
