/**
 * AppWorkspaceSteps: what the analyst can do with this request next. A step that can never apply in this stage
 * (the server says WRONG_STAGE) is not shown at all. Of the rest, the furthest forward step that is available now
 * is the one primary action of the screen and sits first (none is primary when none is available); the others are
 * secondary, and disqualifying (hard to reverse) is a quiet action at the end that asks for confirmation naming the request. A step that cannot be taken is shown with the
 * reason (Constraints); a step that needs a reason asks for it in a dialog (Slips vs mistakes, Tolerance).
 */
import { makeStyles } from '@fluentui/react-components';
import type { TransitionAction } from '@intake/shared/api/submissions';
import type { Transition } from '@intake/shared/definitions/types';
import { useId, useState } from 'react';
import { density, textStyle } from '../../theme/density.ts';
import { AppButton, AppLink } from '../common/index.ts';
import { AppPanel } from './AppPanel.tsx';
import { AppReasonDialog } from './AppReasonDialog.tsx';
import { AppReasons } from './AppReasons.tsx';

/** The steps this screen offers, forward step first. Others the server lists (governance) belong to other screens. */
const ORDER = ['startAssessment', 'sendToDomains', 'requestInfo', 'backToTriage', 'disqualify'] as const;
/** Steps that need more than a reason (a governance body, the decision form) belong to the governance screen: Next steps links there. */
const OTHER_SCREENS: readonly string[] = ['toGovernance', 'recordDecision'];
/** The link text and the place on the governance screen for each of them. */
const GOVERNANCE_LINKS: Readonly<Record<string, { text: string; anchor: string }>> = {
  toGovernance: { text: 'Send to governance…', anchor: 'send' },
  recordDecision: { text: 'Record the decision…', anchor: 'record' },
};
const FORWARD: readonly string[] = ['startAssessment', 'sendToDomains'];

export interface AppWorkspaceStepsProps {
  requestName: string;
  /** Where the governance screen for this request lives; the steps that belong there are offered as links to it. */
  governanceHref?: string;
  actions: readonly TransitionAction[];
  /** Further reasons a step is unavailable (routing not confirmed), by step id. */
  extraBlocked?: Readonly<Record<string, readonly string[]>>;
  /** The workflow's own description of a step, for what the submitter sees and whether it can be undone. */
  transitions?: readonly Transition[] | undefined;
  /** Takes the step; a rejection is shown in the dialog (or by the caller for a step without one). */
  onRun: (action: TransitionAction, reason: string | undefined) => Promise<void>;
  describeError: (error: unknown) => string;
  /** A step taken without a dialog failed: the screen says so (a dialog shows its own failure). */
  onDirectError: (error: unknown) => void;
}

const useStyles = makeStyles({
  list: { listStyleType: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', rowGap: density.gap.field },
  item: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight, alignItems: 'flex-start' },
  note: { ...textStyle.body, margin: 0 },
});

const reasonLabelOf = (id: string): string => (id === 'requestInfo' ? 'Your message to the submitter' : id === 'disqualify' ? 'Why is it being disqualified?' : id === 'reopen' ? 'Why is it being reopened?' : 'Reason');

export function AppWorkspaceSteps({ requestName, governanceHref, actions, extraBlocked = {}, transitions, onRun, describeError, onDirectError }: AppWorkspaceStepsProps) {
  const styles = useStyles();
  const uid = useId();
  const [dialog, setDialog] = useState<TransitionAction | null>(null);
  const [running, setRunning] = useState(false);

  const known = ORDER.map((id) => actions.find((a) => a.transitionId === id)).filter((a): a is TransitionAction => a !== undefined && a.code !== 'WRONG_STAGE');
  // Any other step the server says this person can take now is shown too (Reopen, and any step added later), before Disqualify.
  const others = actions.filter((a) => a.allowed && !(ORDER as readonly string[]).includes(a.transitionId) && !OTHER_SCREENS.includes(a.transitionId));
  const shown = [...known.filter((a) => a.transitionId !== 'disqualify'), ...others, ...known.filter((a) => a.transitionId === 'disqualify')];
  const isBlocked = (a: TransitionAction): boolean => !a.allowed || a.reasons.length > 0 || (extraBlocked[a.transitionId] ?? []).length > 0;
  // Recording a decision is the next step for whoever may take it, also while the decision answers are not saved yet:
  // unmet answers (REQUIREMENT_UNMET) are asked for on the governance screen and do not mean this person is blocked.
  const offered = (a: TransitionAction): boolean => a.allowed || (a.transitionId === 'recordDecision' && a.code === 'REQUIREMENT_UNMET');
  const links = governanceHref === undefined ? [] : actions.filter((a) => offered(a) && GOVERNANCE_LINKS[a.transitionId] !== undefined);
  const primaryId = [...FORWARD].reverse().find((id) => shown.some((a) => a.transitionId === id && !isBlocked(a)));
  const needsDialog = (a: TransitionAction): boolean => a.reason === 'required' || a.confirm !== undefined;

  const click = async (a: TransitionAction): Promise<void> => {
    if (needsDialog(a)) {
      setDialog(a);
      return;
    }
    setRunning(true);
    try {
      await onRun(a, undefined);
    } catch (error) {
      onDirectError(error);
    } finally {
      setRunning(false);
    }
  };

  const spec = (a: TransitionAction): Transition | undefined => transitions?.find((t) => t.id === a.transitionId);

  return (
    <AppPanel title="Next steps" prominent>
      {shown.length === 0 && links.length === 0 ? <p className={styles.note}>There is no step to take from here.</p> : null}
      <ul className={styles.list}>
        {links.map((a) => (
          <li key={a.transitionId} className={styles.item}>
            <AppLink to={`${governanceHref}#${GOVERNANCE_LINKS[a.transitionId]!.anchor}`}>{GOVERNANCE_LINKS[a.transitionId]!.text}</AppLink>
          </li>
        ))}
        {shown.map((a) => {
          const reasons = [...new Set([...a.reasons, ...(extraBlocked[a.transitionId] ?? [])])];
          const blocked = isBlocked(a);
          return (
            <li key={a.transitionId} className={styles.item}>
              <AppButton
                variant={a.transitionId === primaryId ? 'primary' : a.transitionId === 'disqualify' ? 'dangerQuiet' : 'secondary'}
                disabledFocusable={blocked || running}
                aria-describedby={blocked ? `${uid}-${a.transitionId}` : undefined}
                onClick={blocked || running ? undefined : () => void click(a)}
              >
                {a.transitionId === 'disqualify' || needsDialog(a) ? `${a.label}…` : a.label}
              </AppButton>
              {blocked ? <AppReasons id={`${uid}-${a.transitionId}`} reasons={reasons} /> : null}
            </li>
          );
        })}
      </ul>
      {dialog ? (
        <AppReasonDialog
          title={`${dialog.label}: ${requestName}`}
          intro={
            <>
              {dialog.confirm ? <p className={styles.note}>{dialog.confirm}</p> : null}
              {spec(dialog)?.reasonVisibleToSubmitter ? <p className={styles.note}>The submitter will see this.</p> : null}
              {spec(dialog)?.undoable ? <p className={styles.note}>You can undo this, with a reason, until something else happens on this request.</p> : null}
            </>
          }
          reasonLabel={reasonLabelOf(dialog.transitionId)}
          reasonOptional={dialog.reason !== 'required'}
          confirmLabel={`${dialog.label} ${requestName}`}
          variant={dialog.transitionId === 'disqualify' ? 'danger' : 'primary'}
          describeError={describeError}
          onCancel={() => setDialog(null)}
          onConfirm={async (reason) => {
            await onRun(dialog, reason === '' ? undefined : reason);
            setDialog(null);
          }}
        />
      ) : null}
    </AppPanel>
  );
}
