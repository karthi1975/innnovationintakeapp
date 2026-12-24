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
import { useStepText } from './stepText.ts';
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
  /** Names this step and what it is about ("decide:legal:false"): words kept across a Reload go back only to the same key, and words typed for another key are not shown here. */
  keepKey?: string | undefined;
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
  keepKey,
  onConfirm,
  onCancel,
  describeError,
}: AppReasonStepProps) {
  const styles = useStyles();
  const uid = useId();
  const box = useRef<HTMLTextAreaElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  const keeper = useStepText();
  // A step that opens after a reload starts with the words typed before it (taken once).
  const [reason, setReason] = useState(() => (open && keepKey !== undefined ? (keeper?.take(keepKey) ?? '') : ''));
  const [openedFor, setOpenedFor] = useState<string | undefined>(open ? keepKey : undefined);
  const sending = useRef(false);
  const goRef = useRef<HTMLButtonElement>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  // Words typed stay when the step is closed any way but Cancel or a send (the choice above it changed, a reload): they are here when it opens again.
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      // Words typed for another choice (another domain, another way) are not carried into this one.
      const back = keepKey === undefined ? undefined : keeper?.take(keepKey);
      if (back !== undefined) setReason(back);
      else if (keepKey !== openedFor) setReason('');
      setOpenedFor(keepKey);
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
    // The box grows with the words up to a largest height, then scrolls inside itself, so the button below it stays in view.
    if (box.current) Object.assign(box.current.style, { maxHeight: density.stepBoxMax, overflowY: 'auto' });
  }, [open]);

  // Typing can push the button down: bring it back into view (inside the pane that scrolls) without moving anything that is already in view.
  useLayoutEffect(() => {
    if (open) goRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [open, reason]);

  const leave = (): void => {
    setReason('');
    onCancel();
    (opener?.current ?? returnTo.current)?.focus();
  };
  const submit = async (): Promise<void> => {
    if (sending.current || busy || !ready) return;
    sending.current = true;
    setFailure(null);
    setBusy(true);
    try {
      await onConfirm(reason.trim());
      setReason('');
    } catch (error) {
      if (keepKey !== undefined) keeper?.fail(reason.trim(), keepKey);
      setFailure(describeError ? describeError(error) : error instanceof Error ? error.message : 'That did not work. Nothing was changed.');
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.key === 'Escape' && !e.defaultPrevented) {
      e.stopPropagation();
      leave();
    }
  };
  const why = busy ? 'Sending\u2026' : (blockedText ?? (ready ? null : (unavailableText ?? `Write a ${unsavedName} first.`)));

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
