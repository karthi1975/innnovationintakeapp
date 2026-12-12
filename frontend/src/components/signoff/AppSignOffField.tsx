/**
 * AppSignOffField: this IT domain's own sign-off, a checkmark and a comment (D-22, D-27). It shows what is true
 * in words: waiting, signed (who, when, comment), out of date because the answers changed after the sign-off, or
 * closed. Signing is blocked with the reasons beside the button (Constraints); withdrawing a sign-off asks for a
 * reason (Tolerance) and names the request (Slips vs mistakes). Other domains' sign-offs are plain text, see
 * `AppPeerSignOffs`, never a control.
 */
import { Checkbox, Field, Textarea, makeStyles } from '@fluentui/react-components';
import type { ReviewActionState, ReviewDisplayStatus } from '@intake/shared/api/review';
import { useId, useState } from 'react';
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
}

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field, alignItems: 'flex-start', ...textStyle.body },
  line: { margin: 0, overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' },
  small: { margin: 0, ...textStyle.small },
  form: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field, alignSelf: 'stretch', alignItems: 'flex-start' },
  box: { alignSelf: 'stretch' },
});

export function AppSignOffField({ domainLabel, requestName, status, closed, signedOff, withdrawal, signOff, withdraw, onSignOff, onWithdraw, describeError }: AppSignOffFieldProps) {
  const styles = useStyles();
  const uid = useId();
  const [ticked, setTicked] = useState(false);
  const [comment, setComment] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);

  const submit = async (): Promise<void> => {
    if (busy) return;
    if (!ticked) {
      setProblem('Tick the box to confirm that you have reviewed this request.');
      return;
    }
    setProblem(null);
    setFailure(null);
    setBusy(true);
    try {
      await onSignOff(comment.trim() === '' ? undefined : comment.trim());
      setTicked(false);
      setComment('');
    } catch (error) {
      setFailure(describeError(error));
    } finally {
      setBusy(false);
    }
  };

  const signed = status === 'signedOff';
  const outOfDate = status === 'stale' || status === 'needsReReview';

  return (
    <div className={styles.root}>
      {signedOff ? (
        <p className={styles.line}>
          {`${signed ? 'Signed off' : 'Your last sign-off was'} by ${signedOff.by}${whenText(signedOff.at) ? ` on ${whenText(signedOff.at)}` : ''}.`}
          {signedOff.comment ? ` Comment: “${signedOff.comment}”` : ''}
        </p>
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
          {withdraw.allowed ? <p className={styles.small}>You can withdraw it, with a reason, until the decision is recorded.</p> : <AppReasons id={`${uid}-withdraw`} reasons={withdraw.reasons} />}
        </>
      ) : null}

      {!closed && !signed ? (
        <div className={styles.form}>
          <Checkbox
            label={`I have reviewed this request and sign off for ${domainLabel}`}
            checked={ticked}
            disabled={!signOff.allowed}
            onChange={(_, d) => {
              setTicked(d.checked === true);
              setProblem(null);
            }}
          />
          {problem ? (
            <p role="alert" className={styles.small}>
              {problem}
            </p>
          ) : null}
          <Field label="Comment (optional). The submitter can read it." className={styles.box}>
            <Textarea value={comment} rows={3} resize="vertical" disabled={!signOff.allowed} onChange={(_, d) => setComment(d.value)} />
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
            setWithdrawing(false);
          }}
        />
      ) : null}
    </div>
  );
}
