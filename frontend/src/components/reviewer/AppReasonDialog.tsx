/**
 * AppReasonDialog: a step that needs a reason, and says what it is about (HCI Slips vs mistakes: the button
 * names the request; Tolerance; Feedback: a missing reason is said beside the box, not by a dead button).
 * The caller supplies what happens on confirm; a failure is shown in the dialog and the text is kept.
 */
import { DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, Field, Textarea, makeStyles } from '@fluentui/react-components';
import { useId, useState, type ReactNode } from 'react';
import { density, textStyle } from '../../theme/density.ts';
import { AppButton, AppDialog, AppMessageBar } from '../common/index.ts';
import { useUnsaved } from '../layout/unsaved/index.ts';
import { isAnswerLost, useReadAgain } from './answerLost.ts';
import { LostNotice } from './LostNotice.tsx';

export interface AppReasonDialogProps {
  title: string;
  /** What this does and what happens next, in words. */
  intro?: ReactNode;
  /** The label of the reason box, for example "Why are you disqualifying it?". */
  reasonLabel: string;
  /** Said under the box when the reason is left empty. */
  reasonRequiredText?: string;
  /** Controls above the reason box (a choice). Return a message to stop the confirm, or null to go on. */
  beforeReason?: ReactNode;
  validate?: (() => string | null) | undefined;
  /** The button that does it; names the request ("Disqualify INN-2026-0003"). */
  confirmLabel: string;
  variant?: 'primary' | 'danger' | 'secondary';
  /** Optional reasons are allowed to be empty. */
  reasonOptional?: boolean;
  onCancel: () => void;
  /** Resolves when done (the dialog closes); a rejection's message is shown here. */
  onConfirm: (reason: string) => Promise<void>;
  /** Plain words for a failure; defaults to the error's message. */
  describeError?: (error: unknown) => string;
  /** Why it cannot be sent right now (the page's rule changed while the box was open). It is said in the box; the words typed stay. */
  confirmBlocked?: string | undefined;
}

const useStyles = makeStyles({
  content: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field, ...textStyle.body },
  intro: { margin: 0 },
  sent: { ...textStyle.small, alignSelf: 'center' },
});

export function AppReasonDialog({
  title,
  intro,
  reasonLabel,
  reasonRequiredText = 'A reason is required.',
  beforeReason,
  validate,
  confirmLabel,
  variant = 'primary',
  reasonOptional,
  onCancel,
  onConfirm,
  describeError,
  confirmBlocked,
}: AppReasonDialogProps) {
  const styles = useStyles();
  const uid = useId();
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // A lost answer: it may have been done, so it is not sent again before the page has been read again.
  const [ownLost, setLost] = useState(false);
  const again = useReadAgain();
  const lost = again.page ? again.doubt : ownLost;
  // A reason typed and not sent is lost by leaving (ADR-S7).
  useUnsaved('reason', reason.trim() !== '');

  const submit = async (): Promise<void> => {
    if (busy || lost || confirmBlocked) return;
    const blocked = validate?.() ?? null;
    if (blocked) {
      setProblem(blocked);
      return;
    }
    if (!reasonOptional && reason.trim() === '') {
      setProblem(reasonRequiredText);
      return;
    }
    setProblem(null);
    setFailure(null);
    setBusy(true);
    try {
      await onConfirm(reason.trim());
    } catch (error) {
      const text = describeError ? describeError(error) : error instanceof Error ? error.message : 'That did not work. Nothing was changed.';
      if (text !== '' && isAnswerLost(error)) setLost(true);
      else setFailure(text);
      setBusy(false);
    }
  };

  return (
    // Escape cancels like the Cancel button (keyboard users always have a way out); a click outside never does (alert).
    <AppDialog
      open
      modalType="alert"
      onOpenChange={(_, data) => {
        if (!data.open && !busy) onCancel();
      }}
    >
      <DialogSurface aria-describedby={intro ? `${uid}-intro` : undefined}>
        <DialogBody>
          <DialogTitle>{title}</DialogTitle>
          <DialogContent className={styles.content}>
            {intro ? (
              <div id={`${uid}-intro`} className={styles.intro}>
                {intro}
              </div>
            ) : null}
            {beforeReason}
            <Field label={reasonLabel} required={!reasonOptional} validationState={problem ? 'error' : 'none'} {...(problem ? { validationMessage: problem } : {})}>
              <Textarea value={reason} rows={3} resize="vertical" onChange={(_, d) => setReason(d.value)} />
            </Field>
            {confirmBlocked ? (
              <p role="status" className={styles.intro}>
                {confirmBlocked}
              </p>
            ) : null}
            {lost ? (
              <LostNotice earlier={!ownLost} state={again.state} onReload={() => void again.run().then((ok) => ok && setLost(false))} />
            ) : failure ? (
              <div role="alert">
                <AppMessageBar intent="error" title="It was not done.">
                  {failure}
                </AppMessageBar>
              </div>
            ) : null}
          </DialogContent>
          <DialogActions>
            {busy ? (
              <span id={`${uid}-sent`} className={styles.sent}>
                It is already sent.
              </span>
            ) : null}
            {/* Cancel cannot stop a step that is already on its way, and after a lost answer closing does not undo it: the words say so. */}
            <AppButton variant="secondary" disabledFocusable={busy} aria-describedby={busy ? `${uid}-sent` : undefined} onClick={busy ? undefined : onCancel}>
              {ownLost ? 'Close' : 'Cancel'}
            </AppButton>
            <AppButton variant={variant} disabledFocusable={busy || lost || !!confirmBlocked} onClick={() => void submit()}>
              {confirmLabel}
            </AppButton>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </AppDialog>
  );
}
