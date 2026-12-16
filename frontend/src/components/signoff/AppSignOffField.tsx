/**
 * AppSignOffField: this IT domain's own sign-off, one button and an optional comment (D-22, D-27, D-77: no tick box; the
 * button names the act, and withdrawing with a reason is the undo). It shows what is true
 * in words: waiting, signed (who, when, comment), out of date because the answers changed after the sign-off, or
 * closed. Signing is blocked with the reasons beside the button (Constraints); withdrawing a sign-off asks for a
 * reason (Tolerance) and names the request (Slips vs mistakes). Other domains' sign-offs are plain text, see
 * `AppPeerSignOffs`, never a control.
 */
import { Field, Textarea, makeStyles } from '@fluentui/react-components';
import type { ReviewActionState, ReviewDisplayStatus } from '@intake/shared/api/review';
import { useEffect, useId, useRef, useState } from 'react';
import { density, textStyle } from '../../theme/density.ts';
import { AppButton, AppMessageBar } from '../common/index.ts';
import { AppReasonDialog } from '../reviewer/AppReasonDialog.tsx';
import { AppReasons } from '../reviewer/AppReasons.tsx';
import { whenText } from './signoffWords.ts';

export interface AppSignOffFieldProps {
  domainLabel: string;
  requestName: string;
  status: ReviewDisplayStatus;
  /** The review is closed (the domain was removed or the decision was recorded). */
  closed: boolean;
  signedOff?: { by: string; at: string; comment?: string | undefined } | undefined;
  withdrawal?: { reason: string; by: string; at: string } | undefined;
  signOff: ReviewActionState;
  withdraw: ReviewActionState;
  onSignOff: (comment: string | undefined) => Promise<void>;
  onWithdraw: (reason: string) => Promise<void>;
  describeError: (error: unknown) => string;
  /**
   * Text the reviewer chose to keep from an AI brief ("Add to my sign-off note"). Each new `seq` appends `text` to the comment box
   * for the reviewer to edit. It only fills the box: it never signs off or saves.
   */
  addedNote?: { seq: number; text: string } | undefined;
}

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field, alignItems: 'flex-start', ...textStyle.body },
  line: { margin: 0, overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' },
  small: { margin: 0, ...textStyle.small },
  form: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field, alignSelf: 'stretch', alignItems: 'flex-start' },
  box: { alignSelf: 'stretch' },
  message: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight, alignSelf: 'stretch' },
});

export function AppSignOffField({ domainLabel, requestName, status, closed, signedOff, withdrawal, signOff, withdraw, onSignOff, onWithdraw, describeError, addedNote }: AppSignOffFieldProps) {
  const styles = useStyles();
  const uid = useId();
  const [comment, setComment] = useState('');
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  // After this person signs, focus moves to the message that says it was signed and how to withdraw (the button they pressed is gone).
  const [justSigned, setJustSigned] = useState(false);
  const signedMessage = useRef<HTMLDivElement>(null);
  // "Adjust state when a prop changes": a new `seq` appends once, during render, so there is no effect and no second pass.
  const [appliedSeq, setAppliedSeq] = useState(0);
  if (addedNote && addedNote.seq !== appliedSeq) {
    setAppliedSeq(addedNote.seq);
    setComment((prev) => (prev.trim() === '' ? addedNote.text : `${prev.replace(/\s+$/, '')}\n${addedNote.text}`));
  }

  const submit = async (): Promise<void> => {
    if (busy) return;
    setFailure(null);
    setBusy(true);
    try {
      await onSignOff(comment.trim() === '' ? undefined : comment.trim());
      setComment('');
      setJustSigned(true);
    } catch (error) {
      setFailure(describeError(error));
    } finally {
      setBusy(false);
    }
  };

  const signed = status === 'signedOff';
  const outOfDate = status === 'stale' || status === 'needsReReview';
  useEffect(() => {
    if (!justSigned || !signed) return;
    signedMessage.current?.focus();
  }, [justSigned, signed]);

  return (
    <div className={styles.root}>
      {signedOff ? (
        <div ref={signedMessage} tabIndex={-1} role="status" className={styles.message}>
          <p className={styles.line}>
            {`${signed ? 'Signed off' : 'Your last sign-off was'} by ${signedOff.by}${whenText(signedOff.at) ? ` on ${whenText(signedOff.at)}` : ''}.`}
            {signedOff.comment ? ` Comment: “${signedOff.comment}”` : ''}
          </p>
          {!closed && signed && withdraw.allowed ? <p className={styles.small}>You can withdraw it, with a reason, until the decision is recorded.</p> : null}
        </div>
      ) : null}

      {outOfDate ? (
        <AppMessageBar intent="warning" title={`${domainLabel}'s sign-off is out of date.`}>
          {status === 'stale' ? 'The answers changed after it was given. Look at them again, then sign off again.' : 'This request needs another look. Review it again, then sign off again.'}
        </AppMessageBar>
      ) : null}

      {withdrawal && !signed ? <p className={styles.small}>{`Withdrawn by ${withdrawal.by}${whenText(withdrawal.at) ? ` on ${whenText(withdrawal.at)}` : ''}: ${withdrawal.reason}`}</p> : null}

      {closed ? <p className={styles.line}>This review is closed. Nothing more can be done here.</p> : null}

      {!closed && signed ? (
        <>
          <AppButton variant="secondary" disabledFocusable={!withdraw.allowed} aria-describedby={!withdraw.allowed ? `${uid}-withdraw` : undefined} onClick={withdraw.allowed ? () => setWithdrawing(true) : undefined}>
            Withdraw sign-off…
          </AppButton>
          {withdraw.allowed ? null : <AppReasons id={`${uid}-withdraw`} reasons={withdraw.reasons} />}
        </>
      ) : null}

      {!closed && !signed ? (
        <div className={styles.form}>
          <Field label="Comment (optional). The submitter can read it." className={styles.box}>
            <Textarea value={comment} rows={3} resize="vertical" onChange={(_, d) => setComment(d.value)} />
          </Field>
          <AppButton variant="primary" disabledFocusable={!signOff.allowed || busy} aria-describedby={!signOff.allowed ? `${uid}-reasons` : undefined} onClick={signOff.allowed ? () => void submit() : undefined}>
            {`Sign off for ${domainLabel}`}
          </AppButton>
          {!signOff.allowed ? <AppReasons id={`${uid}-reasons`} reasons={signOff.reasons} fold={5} lead="Sign-off is blocked:" /> : null}
        </div>
      ) : null}

      {failure ? (
        <div role="alert" className={styles.box}>
          <AppMessageBar intent="error" title="It was not signed off.">
            {failure}
          </AppMessageBar>
        </div>
      ) : null}

      {withdrawing ? (
        <AppReasonDialog
          title={`Withdraw your sign-off: ${requestName}`}
          intro={<p className={styles.line}>{`${domainLabel} will be waiting for review again, and the request cannot go to governance until it is signed. The submitter can read your reason.`}</p>}
          reasonLabel="Why are you withdrawing it?"
          confirmLabel={`Withdraw sign-off on ${requestName}`}
          variant="danger"
          describeError={describeError}
          onCancel={() => setWithdrawing(false)}
          onConfirm={async (reason) => {
            await onWithdraw(reason);
            setJustSigned(false);
            setWithdrawing(false);
          }}
        />
      ) : null}
    </div>
  );
}
