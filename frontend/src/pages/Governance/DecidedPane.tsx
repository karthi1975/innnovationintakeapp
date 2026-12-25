/**
 * DecidedPane: after the decision, in words: the outcome, the body, the date and any other governance answer, and who recorded it. An
 * administrator, and only a person the server offers the step to, can reopen it, in place, with a reason (the step's own sentence).
 */
import { makeStyles } from '@fluentui/react-components';
import type { TransitionAction } from '@intake/shared/api/submissions';
import type { AnswerValue, Definition } from '@intake/shared/definitions/types';
import { useState } from 'react';
import { dayWords } from '../../components/common/dates.ts';
import { AppButton, AppMessageBar } from '../../components/common/index.ts';
import { shownQuestions } from '../../components/governance/index.ts';
import { AppAnswerList, AppReasonStep, useRegisterNotice, useStepWords } from '../../components/reviewer/index.ts';
import { density, textStyle } from '../../theme/density.ts';
import { text } from '../../theme/semantic.ts';
import { stepSentence } from '../Workspace/AppStepFoot.tsx';
import { useWhoRecorded } from './useWhoRecorded.ts';

const useStyles = makeStyles({
  body: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.section,
    minWidth: 0,
  },
  who: { ...textStyle.body, margin: 0, color: text.muted },
  foot: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.field,
    minWidth: 0,
  },
});

export function DecidedBody({
  id,
  definition,
  viewId,
  answers,
}: {
  id: string;
  definition: Definition;
  viewId: string;
  answers: Readonly<Record<string, AnswerValue | undefined>>;
}) {
  const styles = useStyles();
  const recorded = useWhoRecorded(id, true);
  return (
    <div className={styles.body}>
      <AppAnswerList questions={shownQuestions(definition, viewId, answers)} answers={answers} empty="No decision was recorded." />
      {recorded ? <p className={styles.who}>{`Recorded by ${recorded.name}, ${dayWords(recorded.at, { year: 'always' })}.`}</p> : null}
    </div>
  );
}

const REOPEN_KEY = 'governance:reopen';

export interface ReopenFootProps {
  action: TransitionAction | undefined;
  definition: Definition;
  submitterName: string;
  onReopen: (reason: string) => Promise<void>;
  describeError: (error: unknown) => string;
  onReload: () => void;
  /** Whether a failure leaves Reload as the way on (a conflict, or no clear answer). */
  isConflict: (error: unknown) => boolean;
  /** The reopen may or may not have been taken: said whether the box is open or closed, with the one Reload, until a read has succeeded. */
  unconfirmed?: boolean;
  /** The read after Reload. */
  read?: 'idle' | 'reading' | 'failed';
}

/** "Reopen…" is drawn only when the server offers the step to this person and it can be taken now. */
export function ReopenFoot({ action, definition, submitterName, onReopen, describeError, onReload, isConflict, unconfirmed = false, read = 'idle' }: ReopenFootProps) {
  const styles = useStyles();
  // After a Reload the page starts again: a reason that was typed (and is still held) opens its box again, as on the coordinator's page.
  const words = useStepWords();
  const [open, setOpen] = useState(() => (words?.get(REOPEN_KEY) ?? '').trim() !== '');
  useRegisterNotice(unconfirmed);
  if (action === undefined || !action.allowed) return null;
  const spec = definition.workflow.transitions.find((t) => t.id === action.transitionId);
  return (
    <div className={styles.foot}>
      <div>
        <AppButton variant="secondary" aria-expanded={open} onClick={() => setOpen(true)}>
          Reopen…
        </AppButton>
      </div>
      {unconfirmed ? (
        <div role="alert">
          <AppMessageBar intent="warning" title="We could not confirm that it was reopened.">
            {read === 'failed'
              ? 'The request could not be read yet. It is still not known whether it was reopened. Reload to try reading it again.'
              : read === 'reading'
                ? 'Reading the request again…'
                : 'Reload to see whether it was. What you wrote stays.'}{' '}
            {read === 'reading' ? null : (
              <AppButton variant="secondary" onClick={onReload}>
                Reload
              </AppButton>
            )}
          </AppMessageBar>
        </div>
      ) : null}
      <AppReasonStep
        open={open}
        label="Why is it being reopened?"
        sentence={stepSentence(action, spec, submitterName)}
        button="Reopen"
        keepKey={REOPEN_KEY}
        blockedText={unconfirmed ? 'Reload first.' : undefined}
        doubtSaidElsewhere={unconfirmed}
        onConfirm={onReopen}
        onCancel={() => setOpen(false)}
        describeError={describeError}
        afterFailure={(e) =>
          isConflict(e) ? (
            <AppButton variant="secondary" onClick={onReload}>
              Reload
            </AppButton>
          ) : null
        }
      />
    </div>
  );
}
