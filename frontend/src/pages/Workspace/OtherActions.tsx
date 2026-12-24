/**
 * OtherActions: what is in the "Details" corner box under "Other actions" (ARCH-all-screens "Functions the mock-up does not show"):
 * the steps that are not the foot's (Back to the intake coordinator, Back to assessment, Reopen, any step added later), the link to the
 * governance page, "Move to another version" for an administrator, and what the page adds (the PDF button).
 *
 *   <AppDetailsCorner>
 *     <AppSimilarRequests ... />
 *     <OtherActions steps={step.other} transitions={...} submitterName={name} stageId={view.stage.id} governanceHref={href}
 *       open={open} onOpen={setOpen} onRun={runStep} onMove={admin ? () => setMove(true) : undefined}>{pdfButton}</OtherActions>
 *   </AppDetailsCorner>
 *
 * A step with a reason opens in place, as in the foot, and `open` is the same single value the page holds (`step:<transitionId>`), so a
 * step here and a step in the foot are never open together. A step with no reason is taken at once.
 */
import { makeStyles } from '@fluentui/react-components';
import type { TransitionAction } from '@intake/shared/api/submissions';
import type { Transition } from '@intake/shared/definitions/types';
import type { ReactNode } from 'react';
import { AppButton, AppLink } from '../../components/common/index.ts';
import { AppDetailsSection } from '../../components/request/index.ts';
import { AppReasonStep } from '../../components/reviewer/index.ts';
import { toApiFailure } from '../../services/submissionService.ts';
import { density } from '../../theme/density.ts';
import { needsReason, reasonLabelFor, stepKey, stepSentence } from './AppStepFoot.tsx';

export interface OtherActionsProps {
  /** `DeskStep.other`. */
  steps: readonly TransitionAction[];
  transitions?: readonly Transition[] | undefined;
  submitterName: string;
  stageId: string;
  governanceHref: string;
  open: string;
  onOpen: (key: string) => void;
  onRun: (action: TransitionAction, reason: string | undefined) => Promise<void>;
  describeError?: ((error: unknown) => string) | undefined;
  onError?: ((error: unknown) => void) | undefined;
  /** Asked before a step with no box is taken: false while another step has words in it. */
  mayStart?: (() => boolean) | undefined;
  /** The page said "send or cancel the open step first": said here too, because this box is in front of the page. */
  refused?: boolean | string | undefined;
  /** Reload, offered inside a step that failed because the request changed (the box is in front of the page, so the page's own button is out of reach). */
  onReload?: (() => void) | undefined;
  /** Present for an administrator: opens the move to another version. */
  onMove?: (() => void) | undefined;
  children?: ReactNode;
}

const useStyles = makeStyles({ list: { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', rowGap: density.gap.inline } });

export function OtherActions({
  steps,
  transitions,
  submitterName,
  stageId,
  governanceHref,
  open,
  onOpen,
  onRun,
  describeError,
  onError,
  mayStart,
  refused,
  onReload,
  onMove,
  children,
}: OtherActionsProps) {
  const styles = useStyles();
  const active = steps.find((a) => open === stepKey(a.transitionId));
  const showGovernance = ['domainReview', 'governance', 'decided'].includes(stageId);
  if (steps.length === 0 && !showGovernance && onMove === undefined && children === undefined) return null;
  return (
    <AppDetailsSection title="Other actions">
      {refused ? <p role="status">{typeof refused === 'string' ? refused : 'Send or cancel the open step first. What you wrote in it is kept.'}</p> : null}
      <div className={styles.list}>
        {showGovernance ? <AppLink to={governanceHref}>Sign-offs and governance</AppLink> : null}
        {steps.map((a) => (
          <AppButton
            key={a.transitionId}
            variant="secondary"
            onClick={() => (needsReason(a) ? onOpen(stepKey(a.transitionId)) : mayStart?.() === false ? undefined : void onRun(a, undefined).catch((e: unknown) => onError?.(e)))}
          >
            {needsReason(a) ? `${a.label}…` : a.label}
          </AppButton>
        ))}
        {onMove ? (
          <AppButton variant="secondary" onClick={onMove}>
            Move to another version…
          </AppButton>
        ) : null}
        {children}
      </div>
      {active ? (
        <AppReasonStep
          key={active.transitionId}
          open
          keepKey={`foot:${stepKey(active.transitionId)}`}
          label={reasonLabelFor(active, submitterName)}
          sentence={[
            active.confirm,
            stepSentence(
              active,
              transitions?.find((t) => t.id === active.transitionId),
              submitterName,
            ),
          ]
            .filter(Boolean)
            .join(' ')}
          button={active.label}
          reasonOptional={active.reason !== 'required'}
          onConfirm={(reason) => onRun(active, reason === '' ? undefined : reason)}
          onCancel={() => onOpen('none')}
          describeError={describeError}
          afterFailure={(error) =>
            onReload && toApiFailure(error).code === 'CONFLICT' ? (
              <AppButton variant="secondary" onClick={onReload}>
                Reload
              </AppButton>
            ) : null
          }
        />
      ) : null}
    </AppDetailsSection>
  );
}
