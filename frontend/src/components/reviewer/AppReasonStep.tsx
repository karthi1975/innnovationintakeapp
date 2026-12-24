/**
 * AppReasonStep: a step that needs a reason opens in place (ADR-S6), not in a dialog that hides the request the reason is about. It is the
 * reason box, one sentence that says what is recorded, the button, and Cancel. The page holds which step is open as ONE value, so two can
 * never be open; this part draws one.
 *
 *   const [step, setStep] = useState<'none' | 'remove'>('none');
 *   <AppButton onClick={() => setStep('remove')}>Remove Legal…</AppButton>
 *   <AppReasonStep
 *     open={step === 'remove'}
 *     label="Why is it not for Legal?"
 *     sentence={(reason) => `Records: Legal removed from ITR-2026-0004, with your reason. The requester ${shown ? 'sees' : 'does not see'} it.`}
 *     button="Remove Legal"
 *     onConfirm={async (reason) => { await remove({ domain: 'legal', reason }); setStep('none'); }}
 *     onCancel={() => setStep('none')}
 *   />
 *
 * - The sentence is given by the page, built from the values that are sent (a function of the reason, or plain words), never written by hand
 *   beside them; it must be true.
 * - The button is unavailable (focusable, `aria-disabled`) until there is a reason, and a line beside it says why. `blockedText` is another
 *   reason it is unavailable (a choice above the box is missing); it is said instead.
 * - Focus goes to the box when it opens, and back to the button that opened it on Cancel and on Escape. After a send the page moves focus
 *   (to its done note). The words typed are kept if the send fails.
 * - Typing a reason reports to the page's `UnsavedGuard` ("Your reason is not saved."). The box is empty each time it opens.
 * - Opens and closes with `AppFold`; with reduced motion nothing moves.
 */
import { Field, Textarea, makeStyles } from '@fluentui/react-components';
import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { density, textStyle } from '../../theme/density.ts';
import { text } from '../../theme/semantic.ts';
import { AppButton, AppMessageBar, type AppButtonVariant } from '../common/index.ts';
import { useUnsaved } from '../layout/unsaved/index.ts';
import { AppFold } from '../motion/index.ts';

export interface AppReasonStepProps {
  open: boolean;
  /** The label of the box, as a question: "Why is it not for Legal?". */
  label: string;
  /** What is recorded, in one sentence. Build it from the values that are sent; a function gets the reason as typed so far. */
  sentence: ReactNode | ((reason: string) => ReactNode);
  /** The button that does it, naming the thing: "Remove Legal". */
  button: string;
  variant?: AppButtonVariant | undefined;
  /** Said beside the button while the box is empty. Default "Write a reason first." (or "Write a message first." when `unsavedName` is "message") */
  unavailableText?: string | undefined;
  /** Another reason the button cannot be used yet ("Choose a body first."). It is said in place of `unavailableText`. */
  blockedText?: string | undefined;
  /** The reason may be empty. */
  reasonOptional?: boolean | undefined;
  /** Controls above the box (a choice). */
  extra?: ReactNode;
  /** What the page calls this in the leave warning: "Your reason is not saved." Default "reason". */
  unsavedName?: string | undefined;
  /** Where focus goes back to on Cancel and Escape. Default: whatever had focus when it opened (the button that opened it). */
  opener?: RefObject<HTMLElement | null> | undefined;
  /** Resolves when it is done (the page closes the step); a rejection's message is shown in the step and the words are kept. */
  onConfirm: (reason: string) => Promise<void> | void;
  onCancel: () => void;
  /** Plain words for a failure; defaults to the error's message. */
  describeError?: ((error: unknown) => string) | undefined;
}

const useStyles = makeStyles({
  step: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field, minWidth: 0 },
  sentence: { ...textStyle.body, margin: 0, color: text.primary },
  why: { ...textStyle.small, margin: 0, color: text.muted },
  row: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline, rowGap: density.gap.tight },
  status: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight, minWidth: 0 },
});

export function AppReasonStep({
  open,
  label,
  sentence,
  button,
  variant = 'primary',
  unavailableText,
  blockedText,
  reasonOptional = false,
  extra,
  unsavedName = 'reason',
  opener,
  onConfirm,
  onCancel,
  describeError,
}: AppReasonStepProps) {
  const styles = useStyles();
  const uid = useId();
  const box = useRef<HTMLTextAreaElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  const [reason, setReason] = useState('');
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  // Each opening starts empty.
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setReason('');
      setFailure(null);
      setBusy(false);
    }
  }

  const typed = reason.trim() !== '';
  const ready = (typed || reasonOptional) && !blockedText;
  useUnsaved(unsavedName, open && typed);

  // Take note of the button that opened it, then put the cursor in the box.
  useLayoutEffect(() => {
    if (!open) return;
    const active = document.activeElement;
    returnTo.current = active instanceof HTMLElement && active !== document.body ? active : null;
    box.current?.focus();
  }, [open]);

  const leave = (): void => {
    onCancel();
    (opener?.current ?? returnTo.current)?.focus();
  };
  const submit = async (): Promise<void> => {
    if (busy || !ready) return;
    setFailure(null);
    setBusy(true);
    try {
      await onConfirm(reason.trim());
    } catch (error) {
      setFailure(describeError ? describeError(error) : error instanceof Error ? error.message : 'That did not work. Nothing was changed.');
    } finally {
      setBusy(false);
    }
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.key === 'Escape' && !e.defaultPrevented) {
      e.stopPropagation();
      leave();
    }
  };
  const why = blockedText ?? (ready ? null : (unavailableText ?? `Write a ${unsavedName} first.`));

  return (
    <AppFold open={open}>
      {/* The keyboard handler only catches Escape from the controls inside; the controls themselves are the tab stops. */}
      <div className={styles.step} onKeyDown={onKeyDown}>
        {extra}
        <Field label={label} required={!reasonOptional}>
          <Textarea
            textarea={{ ref: box }}
            value={reason}
            rows={2}
            resize="vertical"
            onChange={(e, d) => {
              // Two rows to start; it grows with the words.
              e.currentTarget.style.height = 'auto';
              e.currentTarget.style.height = `${e.currentTarget.scrollHeight}px`;
              setReason(d.value);
            }}
          />
        </Field>
        <div className={styles.status}>
          <p id={`${uid}-sentence`} className={styles.sentence}>
            {typeof sentence === 'function' ? sentence(reason.trim()) : sentence}
          </p>
        </div>
        {failure ? (
          <div role="alert">
            <AppMessageBar intent="error" title="It was not done.">
              {failure}
            </AppMessageBar>
          </div>
        ) : null}
        <div className={styles.row}>
          <AppButton variant={variant} disabledFocusable={!ready || busy} aria-describedby={why ? `${uid}-sentence ${uid}-why` : `${uid}-sentence`} onClick={ready ? () => void submit() : undefined}>
            {button}
          </AppButton>
          <AppButton variant="ghost" onClick={leave}>
            Cancel
          </AppButton>
          {why ? (
            <p id={`${uid}-why`} className={styles.why}>
              {why}
            </p>
          ) : null}
        </div>
      </div>
    </AppFold>
  );
}
