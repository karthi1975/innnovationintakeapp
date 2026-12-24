/**
 * AppStepFoot: the foot of the coordinator's desk (ARCH-all-screens screen 2, ADR-S5, ADR-S6). One strong action and one sentence; the
 * quiet steps; undo. A step that needs a reason opens in place, under the buttons, never in a dialog that hides the request.
 *
 *   <AppStepFoot submitterName="Sam Ortiz" step={deskStep(...)} transitions={definition.workflow.transitions}
 *     governanceHref={`/submissions/${id}/governance`} bodies={bodies} body={body} onBody={setBody}
 *     undo={view.undo} lastStep={lastStep} open={open} onOpen={setOpen} onRun={runStep} onUndo={undoStep} describeError={describe} />
 *
 * - `step` comes from `deskStep` (`useDeskStep.ts`): which action is strong, whether it can be used, the sentence beside it.
 * - The page holds which step is open as ONE value (`open`: 'none', 'undo', or 'step:<transitionId>'), so two are never open. `OtherActions`
 *   in the corner box reads the same value.
 * - The sentence of a reason step is built from the workflow's own description of the step and the values sent (`stepSentence`), never
 *   written by hand beside them: who reads the reason, and whether the step can be undone.
 * - A step that sends to governance asks which body decides, here, before the button can be used. The body is sent as `governanceBodyId`.
 * - While somebody else has the request, no button: the sentence says who is awaited. In the stage with governance the strong action is a
 *   link to the governance page, where the decision is recorded.
 */
import { makeStyles } from '@fluentui/react-components';
import type { TransitionAction } from '@intake/shared/api/submissions';
import type { UndoAvailability } from '@intake/shared/api/workspace';
import type { Transition } from '@intake/shared/definitions/types';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { AppButton, AppButtonLink, AppRadioGroup } from '../../components/common/index.ts';
import { AppReasons, AppReasonStep, type StepWords } from '../../components/reviewer/index.ts';
import { density, textStyle } from '../../theme/density.ts';
import { text as textColour } from '../../theme/semantic.ts';
import type { DeskStep } from './useDeskStep.ts';

export interface AppStepFootProps {
  submitterName: string;
  step: DeskStep;
  /** The workflow's steps, for what each one says to the submitter and whether it can be undone. */
  transitions?: readonly Transition[] | undefined;
  governanceHref: string;
  /** The governance bodies, for the step that sends to governance. */
  bodies: readonly { id: string; label: string }[];
  body: string | undefined;
  onBody: (id: string) => void;
  undo: UndoAvailability;
  /** The step the person took on this visit, said when it cannot be undone and why. */
  lastStep: string | null;
  /** The one open step: 'none', 'undo' or `step:<transitionId>`. */
  open: string;
  onOpen: (key: string) => void;
  /** Takes the step. A rejection is shown in the step and its words are kept. */
  onRun: (action: TransitionAction, reason: string | undefined, extra?: { governanceBodyId: string }) => Promise<void>;
  onUndo: (reason: string) => Promise<void>;
  describeError?: ((error: unknown) => string) | undefined;
  /** A step taken without a box (the strong button) failed: the page says so. A step with a box shows its own failure. */
  onError?: ((error: unknown) => void) | undefined;
  /** Asked before a step with no box is taken (send, governance): false while another step has words in it, which are then kept. */
  mayStart?: (() => boolean) | undefined;
  /** Something is to be settled first: its block has the page's red button, so this one is not red. */
  settling?: boolean | undefined;
  /** Above the box of Request more information (the AI follow-ups). */
  askExtra?: ReactNode;
}

export const stepKey = (id: string): string => `step:${id}`;

const OPEN_STEP = 'Send or cancel the open step first. What you wrote in it is kept.';
/** A step typed INSIDE Details holds Details open (its box is the only place the words are); a step typed on the page does not. */
export const detailsSaid = (words: Pick<StepWords, 'get'>, other: readonly TransitionAction[], open: string): string | null =>
  other.some((a) => open === stepKey(a.transitionId) && words.get(`foot:${open}`).trim() !== '') ? OPEN_STEP : null;
/** The refusal said inside Details: what to do depends on where the typed step is. */
export const detailsRefusal = (words: Pick<StepWords, 'get' | 'openTyped'>, other: readonly TransitionAction[], open: string): string =>
  detailsSaid(words, other, open) ?? (words.openTyped() ? 'Close Details, then send or cancel the open step.' : 'Close Details, then open or delete the words left behind.');

/** True when the step is taken through a box: it needs a reason, or the workflow asks for a slip guard. */
export const needsReason = (a: TransitionAction): boolean => a.reason === 'required' || a.confirm !== undefined;

const UNDO_WORDS = 'You can undo this until something else happens.';

/** What a reason step records, from the workflow's description of it. */
export function stepSentence(action: TransitionAction, spec: Transition | undefined, submitterName: string): string {
  const reads = `${submitterName} ${spec?.reasonVisibleToSubmitter === false ? 'does not read' : 'reads'}`;
  const undo = spec?.undoable === true ? UNDO_WORDS : 'You cannot undo this.';
  const first =
    action.transitionId === 'requestInfo'
      ? `${reads} your message; the request waits for the reply.`
      : action.transitionId === 'disqualify'
        ? `Ends the request. ${reads} your reason.`
        : `${action.label}. ${reads} your reason.`;
  return `${first} ${undo}`;
}

export const reasonLabelFor = (action: TransitionAction, submitterName: string): string =>
  action.transitionId === 'requestInfo'
    ? `Your message to ${submitterName}`
    : action.transitionId === 'disqualify'
      ? 'Why is it being disqualified?'
      : action.transitionId === 'reopen'
        ? 'Why is it being reopened?'
        : 'Your reason';

const useStyles = makeStyles({
  foot: { display: 'flex', flexDirection: 'column', rowGap: density.gap.inline, minWidth: 0 },
  row: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline, rowGap: density.gap.tight },
  sentence: { ...textStyle.body, margin: 0, color: textColour.primary, flexBasis: '14rem', flexGrow: 1, minWidth: 0 },
  muted: { ...textStyle.small, margin: 0, color: textColour.muted },
});

export function AppStepFoot({
  submitterName,
  step,
  transitions,
  governanceHref,
  bodies,
  body,
  onBody,
  undo,
  lastStep,
  open,
  onOpen,
  onRun,
  onUndo,
  describeError,
  onError,
  mayStart,
  settling,
  askExtra,
}: AppStepFootProps) {
  const styles = useStyles();
  const uid = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const spec = (a: TransitionAction): Transition | undefined => transitions?.find((t) => t.id === a.transitionId);
  const strong = step.action;
  const sayId = `${uid}-say`;
  const said = step.available ? step.records : step.sentence;
  const opened = (a: TransitionAction): boolean => open === stepKey(a.transitionId);
  const quietOpen = [...step.quiet, ...(strong && step.kind === 'step' && needsReason(strong) ? [strong] : [])].find(opened);
  // While a step is open it is the only thing in the foot: the foot is short, so the panes above it keep their height.
  const stepOpen = quietOpen !== undefined || open === 'undo';
  // When the step is closed again, the cursor goes back to the button that opened it (that button was not drawn while the step was open).
  const lastOpen = useRef('none');
  useEffect(() => {
    if (open !== 'none') lastOpen.current = open;
    else if (lastOpen.current !== 'none') {
      const back = lastOpen.current;
      lastOpen.current = 'none';
      rootRef.current?.querySelector<HTMLElement>(`[data-opener="${back}"]`)?.focus();
    }
  }, [open]);
  // One press is one request: while a step with no box is being taken, the foot says so and nothing else can be started from it.
  const [running, setRunning] = useState(false);
  const runningRef = useRef(false);
  const press = (a: TransitionAction): void => {
    if (needsReason(a)) return onOpen(stepKey(a.transitionId));
    if (runningRef.current || mayStart?.() === false) return;
    runningRef.current = true;
    setRunning(true);
    const done = (): void => {
      runningRef.current = false;
      setRunning(false);
    };
    const taken = a.transitionId === 'toGovernance' && body !== undefined ? onRun(a, undefined, { governanceBodyId: body }) : onRun(a, undefined);
    void taken.catch((e: unknown) => onError?.(e)).finally(done);
  };

  return (
    <div ref={rootRef} className={styles.foot} role="group" aria-label="Next step">
      {stepOpen ? null : (
        <>
          {step.kind === 'step' && step.needsBody ? (
            <AppRadioGroup label="Which governance body decides?" options={bodies.map((b) => ({ value: b.id, label: b.label }))} value={body} onChange={onBody} layout="horizontal" />
          ) : null}
          <div className={styles.row}>
            {strong && step.kind === 'step' ? (
              <AppButton
                data-opener={stepKey(strong.transitionId)}
                variant={settling || !step.available || quietOpen !== undefined ? 'secondary' : 'primary'}
                disabledFocusable={!step.available || running}
                aria-busy={running || undefined}
                aria-describedby={said ? sayId : undefined}
                onClick={step.available && !running ? () => press(strong) : undefined}
              >
                {needsReason(strong) ? `${strong.label}…` : strong.label}
              </AppButton>
            ) : null}
            {strong && step.kind === 'link' ? (
              step.available ? (
                <AppButtonLink variant={settling || !step.available || quietOpen !== undefined ? 'secondary' : 'primary'} to={governanceHref} aria-describedby={said ? sayId : undefined}>
                  {strong.label}
                </AppButtonLink>
              ) : (
                <AppButton variant={settling || !step.available || quietOpen !== undefined ? 'secondary' : 'primary'} disabledFocusable aria-describedby={said ? sayId : undefined}>
                  {strong.label}
                </AppButton>
              )
            ) : null}
            {said ? (
              <p id={sayId} className={styles.sentence}>
                {running ? 'Sending\u2026' : said}
              </p>
            ) : null}
          </div>
          {!step.available && step.reasons.length > 1 ? <AppReasons reasons={step.reasons} fold={0} /> : null}

          <div className={styles.row}>
            {step.quiet.map((a) => {
              const blocked = !a.allowed;
              const why = `${uid}-why-${a.transitionId}`;
              return (
                <span key={a.transitionId}>
                  <AppButton
                    data-opener={stepKey(a.transitionId)}
                    variant={a.transitionId === 'disqualify' ? 'ghost' : 'secondary'}
                    disabledFocusable={blocked || running}
                    aria-describedby={blocked ? why : undefined}
                    onClick={blocked || running ? undefined : () => onOpen(stepKey(a.transitionId))}
                  >
                    {`${a.label}…`}
                  </AppButton>
                  {blocked ? <AppReasons id={why} reasons={a.reasons} /> : null}
                </span>
              );
            })}
            {undo.available ? (
              <AppButton data-opener="undo" variant="ghost" onClick={() => onOpen('undo')}>
                {`Undo “${undo.label ?? 'last step'}”…`}
              </AppButton>
            ) : null}
          </div>
          {!undo.available && lastStep && undo.reasons.length > 0 ? (
            <p className={styles.muted}>{lastStep.endsWith('(undone)') ? undo.reasons.join(' ') : `You took the step “${lastStep}”. ${undo.reasons.join(' ')}`}</p>
          ) : null}
        </>
      )}
      {quietOpen ? (
        <AppReasonStep
          key={quietOpen.transitionId}
          open
          keepKey={`foot:${stepKey(quietOpen.transitionId)}`}
          label={reasonLabelFor(quietOpen, submitterName)}
          sentence={[quietOpen.confirm, stepSentence(quietOpen, spec(quietOpen), submitterName)].filter(Boolean).join(' ')}
          button={quietOpen.label}
          variant={quietOpen.transitionId === 'disqualify' ? 'danger' : 'primary'}
          reasonOptional={quietOpen.reason !== 'required'}
          extra={quietOpen.transitionId === 'requestInfo' ? askExtra : undefined}
          unsavedName={quietOpen.transitionId === 'requestInfo' ? 'message' : 'reason'}
          onConfirm={(reason) => onRun(quietOpen, reason === '' ? undefined : reason)}
          onCancel={() => onOpen('none')}
          describeError={describeError}
        />
      ) : null}
      {open === 'undo' ? (
        <AppReasonStep
          open
          keepKey="foot:undo"
          label="Why are you undoing it?"
          sentence={`Puts the request back. ${submitterName} sees that it was undone, and your reason. The history keeps both.`}
          button={`Undo ${undo.label ?? 'last step'}`}
          variant="danger"
          onConfirm={(reason) => onUndo(reason)}
          onCancel={() => onOpen('none')}
          describeError={describeError}
        />
      ) : null}
    </div>
  );
}
