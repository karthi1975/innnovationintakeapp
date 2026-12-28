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
 * - While it is sending there is no Cancel and Escape does nothing (the words are kept for a failure). Focus goes to the box when it opens, and back to the button that opened it on Cancel and on Escape. After a send the page moves focus
 *   (to its done note). The words typed are kept if the send fails.
 * - Typing a reason reports to the page's `UnsavedGuard` ("Your reason is not saved."). Where the page gives a `StepWords` store and a
 *   `keepKey`, the words live in the store under that key: the box shows them whenever that key opens, through a closed step, a changed choice
 *   or a Reload; only Cancel, a send that went through, or leaving the page delete them. Without a store (the review page) the box is empty each time it opens.
 * - Opens and closes with `AppFold`; with reduced motion nothing moves.
 */
import { Field, Textarea, makeStyles } from '@fluentui/react-components';
import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { isAnswerLost, useReadAgain } from './answerLost.ts';
import { LostNotice } from './LostNotice.tsx';
import { useStepWords, useWordsOf } from './stepWords.ts';
import { density, textStyle } from '../../theme/density.ts';
import { text } from '../../theme/semantic.ts';
import { AppButton, AppMessageBar, type AppButtonVariant } from '../common/index.ts';
import { whileSettling } from '../../hooks/useShowsMessages.ts';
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
  /** Names this step and what it is about ("decide:legal:false"). With the page's `StepWords` the words live there under this key: a Reload, a closed step or a changed choice never loses or moves them. */
  keepKey?: string | undefined;
  /** Resolves when it is done (the page closes the step); a rejection's message is shown in the step and the words are kept. */
  onConfirm: (reason: string) => Promise<void> | void;
  onCancel: () => void;
  /** Plain words for a failure; defaults to the error's message. Empty: the page says it elsewhere, and the step shows no failure note. */
  describeError?: ((error: unknown) => string) | undefined;
  /** Something to press beside a failure ("Reload"), given the error. */
  afterFailure?: ((error: unknown) => ReactNode) | undefined;
  /** The page says the doubt itself, beside the step (with its own Reload): the step stays blocked but adds no notice. */
  doubtSaidElsewhere?: boolean | undefined;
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
  afterFailure,
  doubtSaidElsewhere = false,
}: AppReasonStepProps) {
  const styles = useStyles();
  const uid = useId();
  const box = useRef<HTMLTextAreaElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  // With the page's store the words live there, under the key, and nowhere else; without it (the review page) the step keeps its own.
  const store = useStepWords();
  const stored = useWordsOf(store, keepKey);
  const [local, setLocal] = useState('');
  const keyed = store !== null && keepKey !== undefined;
  const reason = keyed ? stored : local;
  const setReason = (text: string): void => (keyed ? store.set(keepKey, text) : setLocal(text));
  const sending = useRef(false);
  const goRef = useRef<HTMLButtonElement>(null);
  const [failure, setFailure] = useState<{ text: string; error: unknown; lost: boolean } | null>(null);
  const again = useReadAgain();
  const [busy, setBusy] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setFailure(null);
      setBusy(false);
    }
  }

  const typed = reason.trim() !== '';
  // A lost answer: it may have been done, so it is not sent a second time before the page has been read again.
  const ownLost = failure?.lost === true;
  const lost = again.page ? again.doubt : ownLost;
  const ready = (typed || reasonOptional) && !blockedText && !lost;
  useUnsaved(unsavedName, open && typed);
  // The page asks its store whether a step is open with words in it.
  useLayoutEffect(() => {
    if (!open || !keyed) return undefined;
    store.setOpen(keepKey, true);
    return () => store.setOpen(keepKey, false);
  }, [open, keyed, store, keepKey]);

  // Take note of the button that opened it, then put the cursor in the box.
  useLayoutEffect(() => {
    if (!open) return;
    const active = document.activeElement;
    returnTo.current = active instanceof HTMLElement && active !== document.body ? active : null;
    box.current?.focus();
    // The box grows with the words up to a largest height, then scrolls inside itself, so the button below it stays in view.
    if (box.current) {
      Object.assign(box.current.style, { maxHeight: density.stepBoxMax, overflowY: 'auto', height: 'auto' });
      box.current.style.height = `${box.current.scrollHeight}px`;
    }
  }, [open]);

  // Typing can push the button down: bring it back into view (inside the pane that scrolls) without moving anything that is already in view.
  useLayoutEffect(() => {
    if (open) goRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [open, reason]);

  // A failure is said above the button: it is brought into view whole, the button first so that both are when there is room. The cursor is not moved.
  const failedRef = useRef<HTMLDivElement>(null);
  const buttonsRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const said = failedRef.current;
    if (failure === null || !said) return undefined;
    const show = (): void => {
      buttonsRef.current?.scrollIntoView?.({ block: 'nearest' });
      said.scrollIntoView?.({ block: 'nearest' });
    };
    show();
    return whileSettling([said], show);
  }, [failure]);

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
      const text = describeError ? describeError(error) : error instanceof Error ? error.message : 'That did not work. Nothing was changed.';
      // Text kept empty by the page means it says it elsewhere (the governance page): then nothing is said here.
      setFailure({ text, error, lost: text !== '' && isAnswerLost(error) });
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.key === 'Escape' && !e.defaultPrevented) {
      e.stopPropagation();
      if (!busy) leave(); // a send on its way is not stopped by Escape: its words are kept for a failure
    }
  };
  const why = busy ? 'Sending\u2026' : lost ? 'Reload first.' : (blockedText ?? (ready ? null : (unavailableText ?? `Write a ${unsavedName} first.`)));

  return (
    <AppFold open={open}>
      {/* The keyboard handler only catches Escape from the controls inside; the controls themselves are the tab stops. */}
      <div className={styles.step} onKeyDown={onKeyDown}>
        {extra}
        <Field label={label} required={!reasonOptional}>
          <Textarea
            textarea={{ ref: box, ...(keepKey === undefined ? {} : { 'data-step-key': keepKey }) }}
            value={reason}
            readOnly={busy}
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
        {lost && !doubtSaidElsewhere && !(failure !== null && failure.text === '') ? (
          <div ref={failedRef}>
            <LostNotice earlier={!ownLost} state={again.state} onReload={() => void again.run().then((ok) => ok && setFailure(null))} />
          </div>
        ) : failure && failure.text !== '' ? (
          <div ref={failedRef} role="alert">
            <AppMessageBar intent="error" title="It was not done.">
              {failure.text} {afterFailure?.(failure.error)}
            </AppMessageBar>
          </div>
        ) : null}
        <div ref={buttonsRef} className={styles.row}>
          <AppButton
            variant={variant}
            disabledFocusable={!ready || busy}
            aria-describedby={why ? `${uid}-sentence ${uid}-why` : `${uid}-sentence`}
            onClick={ready ? () => void submit() : undefined}
          >
            {button}
          </AppButton>
          {busy ? null : (
            <AppButton variant="ghost" onClick={leave}>
              Cancel
            </AppButton>
          )}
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
