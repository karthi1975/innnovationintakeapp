/**
 * AppSignOffField: this IT domain's own sign-off, one button and an optional comment (D-22, D-27, D-77: no tick box; the
 * button names the act, and withdrawing with a reason is the undo). It shows what is true
 * in words: waiting, signed (who, when, comment), out of date because the answers changed after the sign-off, or
 * closed. Signing is blocked with the reasons beside the button (Constraints); withdrawing a sign-off asks for a
 * reason (Tolerance) and names the request (Slips vs mistakes). Other domains' sign-offs are plain text, see
 * `AppPeerSignOffs`, never a control.
 */
import { Field, Textarea, makeStyles, mergeClasses } from '@fluentui/react-components';
import type { ReviewActionState, ReviewDisplayStatus } from '@intake/shared/api/review';
import { useEffect, useId, useRef, useState } from 'react';
import { density, textStyle } from '../../theme/density.ts';
import { text as semanticText } from '../../theme/semantic.ts';
import { AppButton, AppMessageBar } from '../common/index.ts';
import { useUnsaved } from '../layout/unsaved/index.ts';
import { isAnswerLost, useReadAgain } from '../reviewer/answerLost.ts';
import { AppReasonDialog } from '../reviewer/AppReasonDialog.tsx';
import { AppReasons } from '../reviewer/AppReasons.tsx';
import { LostNotice } from '../reviewer/LostNotice.tsx';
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
  /** The signed-in person, named in the line beside the button ("by Dana Cho"). Left out of the line when absent: nothing is claimed that is not known. */
  actorName?: string | undefined;
  /** The page's own words for why sign-off is blocked, one line each. Absent or empty: the server's sentence is shown. */
  blockedWords?: readonly string[] | undefined;
  /**
   * Opt in, for the review desk: the comment box starts one line tall and becomes three when the person comes to it or has text in it (the same
   * element, the text kept, and it never shrinks again, so the button does not move under the pointer); one reason is one plain line on the
   * button's line, "First, " and the page's words ("First, answer the question above."), or the server's sentence as it is; and the
   * "You can sign off now." line takes no room until it speaks. Off by default: nothing changes without it.
   */
  compact?: boolean | undefined;
}

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field, alignItems: 'flex-start', ...textStyle.body },
  line: { margin: 0, overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' },
  small: { margin: 0, ...textStyle.small },
  form: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field, alignSelf: 'stretch', alignItems: 'flex-start' },
  box: { alignSelf: 'stretch' },
  // The button keeps its place: it is the first thing in the row and does not shrink, so the line beside it can change length freely.
  row: { display: 'flex', alignItems: 'flex-start', columnGap: density.gap.inline, alignSelf: 'stretch' },
  button: { flexShrink: 0 },
  record: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight, minWidth: 0, flexGrow: 1, color: semanticText.primary },
  ready: { margin: 0, minHeight: '1.25em', ...textStyle.small, color: semanticText.muted },
  readyCompact: { minHeight: '0' },
  // One line: the button and what it records, or why it is blocked, centred on each other.
  rowCompact: { alignItems: 'center' },
  // One line tall to begin with: the field's own minimum height would make it three.
  oneLine: { minHeight: density.size.control },
  message: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight, alignSelf: 'stretch' },
});

export function AppSignOffField({
  domainLabel,
  requestName,
  status,
  closed,
  signedOff,
  withdrawal,
  signOff,
  withdraw,
  onSignOff,
  onWithdraw,
  describeError,
  addedNote,
  actorName,
  blockedWords,
  compact = false,
}: AppSignOffFieldProps) {
  const styles = useStyles();
  const uid = useId();
  const [comment, setComment] = useState('');
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The answer to the sign-off was lost: it may have been recorded, so it is not sent again before the page has been read again.
  // With a page above, the doubt is the page's (it ends only when the page was read again); on its own the field keeps it.
  const [ownLost, setLost] = useState(false);
  const again = useReadAgain();
  const lost = again.page ? again.doubt : ownLost;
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

  // "You can sign off now." is said once, when a block that was there ends. A page that opens ready says nothing.
  const [wasAllowed, setWasAllowed] = useState(signOff.allowed);
  const [unblocked, setUnblocked] = useState(false);
  if (wasAllowed !== signOff.allowed) {
    setWasAllowed(signOff.allowed);
    setUnblocked(signOff.allowed);
  }
  const reasons = blockedWords !== undefined && blockedWords.length > 0 ? blockedWords : signOff.reasons;
  const hasComment = comment.trim() !== '';
  // A comment typed and not signed off is lost by leaving (ADR-S7); signing clears it.
  useUnsaved('comment', hasComment);
  // Compact: the box grows when the person comes to it, and stays grown (the button below must not move when they press it).
  const [came, setCame] = useState(false);
  const grown = !compact || came || comment !== '';
  // One reason is one plain line. The page's own words ("Answer the question above.") follow "First, "; the server's sentence is said as it is.
  const first = reasons.length === 1 ? reasons[0] : undefined;
  const oneReason =
    compact && first !== undefined ? (blockedWords !== undefined && blockedWords.length > 0 ? `First, ${first.charAt(0).toLowerCase()}${first.slice(1)}` : first) : undefined;

  const submit = async (): Promise<void> => {
    if (busy || lost) return;
    setFailure(null);
    setBusy(true);
    try {
      await onSignOff(comment.trim() === '' ? undefined : comment.trim());
      setComment('');
      setJustSigned(true);
    } catch (error) {
      if (isAnswerLost(error)) setLost(true);
      else setFailure(describeError(error));
    } finally {
      setBusy(false);
    }
  };

  const signed = status === 'signedOff';
  // A read that shows it signed ends this field's own doubt for good: a later withdrawal must not bring the old notice back.
  if (signed && ownLost) setLost(false);
  // Signed (by this person's failed press that the re-read overtook, or by a colleague while a comment was being typed): the typed comment, when the sign-off did not take it.
  const notSent = signed && comment.trim() !== '' && (signedOff?.comment ?? '').trim() !== comment.trim() ? comment : '';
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
        <AppMessageBar intent="warning" title={`${domainLabel}'s sign-off needs another look.`}>
          {status === 'stale'
            ? 'The answers changed after it was given. Look at them again, then sign off again.'
            : 'This request needs another look. Review it again, then sign off again.'}
        </AppMessageBar>
      ) : null}

      {withdrawal && !signed ? (
        <p className={styles.small}>{`Withdrawn by ${withdrawal.by}${whenText(withdrawal.at) ? ` on ${whenText(withdrawal.at)}` : ''}: ${withdrawal.reason}`}</p>
      ) : null}

      {closed ? <p className={styles.line}>This review is closed. Nothing more can be done here.</p> : null}

      {!closed && signed ? (
        <>
          <AppButton
            variant="secondary"
            disabledFocusable={!withdraw.allowed}
            aria-describedby={!withdraw.allowed ? `${uid}-withdraw` : undefined}
            onClick={withdraw.allowed ? () => setWithdrawing(true) : undefined}
          >
            Withdraw sign-off…
          </AppButton>
          {withdraw.allowed ? null : <AppReasons id={`${uid}-withdraw`} reasons={withdraw.reasons} />}
        </>
      ) : null}

      {!closed && !signed ? (
        <div className={styles.form}>
          <Field label="Comment (optional). The submitter can read it." className={styles.box}>
            <Textarea
              value={comment}
              rows={grown ? 3 : 1}
              resize="vertical"
              {...(compact && !grown ? { className: styles.oneLine, textarea: { className: styles.oneLine } } : {})}
              {...(compact ? { onFocus: () => setCame(true) } : {})}
              onChange={(_, d) => setComment(d.value)}
            />
          </Field>
          <div className={mergeClasses(styles.row, compact && styles.rowCompact)}>
            <AppButton
              className={styles.button}
              variant="primary"
              disabledFocusable={!signOff.allowed || busy || lost}
              aria-describedby={`${uid}-record`}
              onClick={signOff.allowed ? () => void submit() : undefined}
            >
              {`Sign off for ${domainLabel}`}
            </AppButton>
            <div className={styles.record}>
              <div id={`${uid}-record`}>
                {signOff.allowed ? (
                  <>
                    <p className={styles.line}>
                      <strong>You are recording: </strong>
                      {`${requestName} signed off for ${domainLabel}${actorName ? `, by ${actorName}` : ''}, today.`}
                    </p>
                    {hasComment ? <p className={styles.line}>Your comment goes with it, and the person who made the request can read it.</p> : null}
                  </>
                ) : oneReason !== undefined ? (
                  <p className={styles.line}>{oneReason}</p>
                ) : (
                  <AppReasons reasons={reasons} fold={5} lead="Sign-off is blocked:" />
                )}
              </div>
              <p role="status" data-testid="can-sign" className={mergeClasses(styles.ready, compact && styles.readyCompact)}>
                {signOff.allowed && unblocked ? 'You can sign off now.' : ''}
              </p>
            </div>
          </div>
        </div>
      ) : null}

      {/* The re-read overtook the failure: it is signed off now, so there is nothing to try again. What was typed and not used stays to copy. */}
      {notSent !== '' ? (
        <div className={styles.message}>
          <p className={styles.line} role="status">
            Your comment was not sent.
          </p>
          <Field label="Your comment, not sent. You can copy it." className={styles.box}>
            <Textarea value={notSent} readOnly rows={3} resize="vertical" />
          </Field>
        </div>
      ) : null}

      {/* Another step lost its answer: that step says it, with Reload; here the button is only held back. */}
      {lost && !signed && !ownLost ? (
        <p className={styles.line} role="status">
          Reload first.
        </p>
      ) : null}
      {lost && !signed && ownLost ? (
        <div className={styles.box}>
          <LostNotice
            what="signed off"
            state={again.state}
            onReload={() => void again.run().then((ok) => ok && setLost(false))}
          />
        </div>
      ) : null}

      {failure && !signed ? (
        <div role="alert" className={styles.box}>
          <AppMessageBar intent="error" title="It was not signed off.">
            {failure}
          </AppMessageBar>
        </div>
      ) : null}

      {withdrawing ? (
        <AppReasonDialog
          title={`Withdraw your sign-off: ${requestName}`}
          intro={
            <p
              className={styles.line}
            >{`${domainLabel} will be waiting for review again, and the request cannot go to governance until it is signed. The submitter can read your reason.`}</p>
          }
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
