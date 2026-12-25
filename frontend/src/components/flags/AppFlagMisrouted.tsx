/**
 * AppFlagMisrouted: "this request does not belong with my IT domain" (D-46). It is a message to the business
 * analyst, not a dead end: it asks for a reason, says what happens next, and afterwards shows the flag as open
 * ("waiting for the analyst") or resolved (kept or removed, with the analyst's reason). Signing off stays possible.
 */
import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import type { ReviewActionState } from '@intake/shared/api/review';
import type { MisrouteFlagView } from '@intake/shared/api/workspace';
import { useId, useState } from 'react';
import { density, media, textStyle } from '../../theme/density.ts';
import { AppBadge, AppButton } from '../common/index.ts';
import { AppReasonDialog } from '../reviewer/AppReasonDialog.tsx';
import { AppReasons } from '../reviewer/AppReasons.tsx';
import { whenText } from '../signoff/signoffWords.ts';

export interface AppFlagMisroutedProps {
  domainLabel: string;
  requestName: string;
  flags: readonly MisrouteFlagView[];
  action: ReviewActionState;
  onFlag: (reason: string) => Promise<void>;
  describeError: (error: unknown) => string;
  /** Who answers the flag, in words. `business analyst` unless the definition says the requester's answers route the request. */
  handler?: 'business analyst' | 'intake coordinator';
  /**
   * The quiet look for the domain review desk (ARCH-evidence-desk ADR-E9): only a quiet button; the sentence above it is gone
   * and its last words, "You can still sign off.", move into the dialog. A sent message and the flags stand on their own
   * full line below. Off by default: nothing changes without it.
   */
  compact?: boolean;
}

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field, alignItems: 'flex-start', ...textStyle.body },
  list: { margin: 0, padding: 0, listStyleType: 'none', display: 'flex', flexDirection: 'column', rowGap: density.gap.inline, alignSelf: 'stretch' },
  row: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight },
  text: { margin: 0, overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' },
  small: { margin: 0, ...textStyle.small },
  // Compact: the button is alone in its row; what follows it takes the full line below.
  full: { alignSelf: 'stretch', display: 'flex', flexDirection: 'column', rowGap: density.gap.field },
  // Compact: the control is exactly the button until there is something to say below it, so it sits on the same line as what is beside it.
  rootCompact: { rowGap: '0' },
  fullOpen: { marginTop: density.gap.field },
  // On a phone the button starts its own line, so it is set back by its own padding and edge and its words line up with the text.
  pullNarrow: { [media.narrow]: { marginLeft: `calc(-1 * (${density.pad.controlH} + ${tokens.strokeWidthThin}))` } },
  reasonsCompact: { marginTop: density.gap.tight },
});

export function AppFlagMisrouted({ domainLabel, requestName, flags, action, onFlag, describeError, handler = 'business analyst', compact = false }: AppFlagMisroutedProps) {
  const styles = useStyles();
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  // The same person, said the way the definition's process names them.
  const analyst = handler === 'intake coordinator' ? 'intake coordinator' : 'analyst';
  const reasons = !action.allowed ? <AppReasons id={`${uid}-why`} reasons={action.reasons} fold={5} /> : null;
  const sentLine = (
    <div role="status" aria-live="polite">
      {sent ? <p className={styles.text}>{`Sent to the ${handler}. They decide whether ${domainLabel} stays on this request, and their answer will show here.`}</p> : null}
    </div>
  );
  const list =
    flags.length > 0 ? (
      <ul className={styles.list} aria-label="Flags you raised">
        {flags.map((f) => (
          <li key={f.id} className={styles.row}>
            <span>
              <AppBadge variant={f.status === 'open' ? 'warning' : 'neutral'}>
                {f.status === 'open' ? `Open: waiting for the ${analyst}` : f.resolution?.kind === 'remove' ? 'Resolved: domain removed' : 'Resolved: domain kept'}
              </AppBadge>
            </span>
            <p className={styles.text}>{`You wrote: “${f.reason}”`}</p>
            <p className={styles.small}>{`Raised by ${f.by.name}${whenText(f.at) ? ` on ${whenText(f.at)}` : ''}.`}</p>
            {f.resolution ? <p className={styles.text}>{`${analyst === 'analyst' ? 'Analyst' : 'Intake coordinator'} ${f.resolution.by.name}: “${f.resolution.reason}”`}</p> : null}
          </li>
        ))}
      </ul>
    ) : null;
  // Taken after all (a lost answer, read again): the person's own flag is open now and nothing more can be sent, so the box closes.
  // If it cannot be sent for any other reason the box stays, with the words in it, and says why.
  if (open && !action.allowed && flags.some((f) => f.status === 'open')) setOpen(false);
  const dialog = open ? (
    <AppReasonDialog
      title={`Flag as misrouted: ${requestName}`}
      intro={
        <p
          className={styles.text}
        >{`This sends a message to the ${handler}. ${domainLabel} stays on the request until the ${analyst} decides, and governance waits for that answer. ${compact ? 'You can still sign off. ' : ''}The submitter does not see your flag until it is answered.`}</p>
      }
      reasonLabel="Why does this not belong with your IT domain?"
      confirmLabel={`Send flag on ${requestName}`}
      describeError={describeError}
      confirmBlocked={!action.allowed ? `It cannot be sent now. ${action.reasons.join(' ')} What you wrote is kept.`.replace('  ', ' ') : undefined}
      onCancel={() => setOpen(false)}
      onConfirm={async (reason) => {
        await onFlag(reason);
        setSent(true);
        setOpen(false);
      }}
    />
  ) : null;
  const button = (
    <AppButton
      className={compact ? styles.pullNarrow : undefined}
      variant={compact ? 'ghost' : 'secondary'}
      disabledFocusable={!action.allowed}
      aria-describedby={!action.allowed ? `${uid}-why` : undefined}
      onClick={action.allowed ? () => setOpen(true) : undefined}
    >
      {`Not for ${domainLabel}? Flag as misrouted…`}
    </AppButton>
  );

  if (compact) {
    // The button is alone in its row; the sent message and the flags take the full line below it.
    return (
      <div className={mergeClasses(styles.root, styles.rootCompact)}>
        {button}
        {reasons ? <div className={styles.reasonsCompact}>{reasons}</div> : null}
        <div className={mergeClasses(styles.full, (sent || flags.length > 0) && styles.fullOpen)}>
          {sentLine}
          {list}
        </div>
        {dialog}
      </div>
    );
  }
  return (
    <div className={styles.root}>
      <p className={styles.text}>{`If ${domainLabel} should not review this request, tell the ${handler}. You can still sign off.`}</p>
      {button}
      {reasons}
      {sentLine}
      {list}
      {dialog}
    </div>
  );
}
