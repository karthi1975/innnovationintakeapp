/**
 * DecidedPane: after the decision, in words: the outcome, the body, the date and any other governance answer, and who recorded it. An
 * administrator, and only a person the server offers the step to, can reopen it, in place, with a reason (the step's own sentence).
 */
import { makeStyles } from '@fluentui/react-components';
import type { TransitionAction } from '@intake/shared/api/submissions';
import type { AnswerValue, Definition } from '@intake/shared/definitions/types';
import { useState } from 'react';
import { dayWords } from '../../components/common/dates.ts';
import { AppButton } from '../../components/common/index.ts';
import { shownQuestions } from '../../components/governance/index.ts';
import { AppAnswerList, AppReasonStep, useStepWords } from '../../components/reviewer/index.ts';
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
  /** Said instead of letting the button be used: a reopen of which the answer was lost must be read again first. */
  blockedText?: string | undefined;
  /** The read after Reload: while it fails the way on is another Reload (the step's own failure note, with its Reload, is gone by then). */
  read?: 'idle' | 'reading' | 'failed';
}

/** "Reopen…" is drawn only when the server offers the step to this person and it can be taken now. */
export function ReopenFoot({ action, definition, submitterName, onReopen, describeError, onReload, isConflict, blockedText, read = 'idle' }: ReopenFootProps) {
  const styles = useStyles();
  // After a Reload the page starts again: a reason that was typed (and is still held) opens its box again, as on the coordinator's page.
  const words = useStepWords();
  const [open, setOpen] = useState(() => (words?.get(REOPEN_KEY) ?? '').trim() !== '');
  if (action === undefined || !action.allowed) return null;
  const spec = definition.workflow.transitions.find((t) => t.id === action.transitionId);
  return (
    <div className={styles.foot}>
      <div>
        <AppButton variant="secondary" aria-expanded={open} onClick={() => setOpen(true)}>
          Reopen…
        </AppButton>
      </div>
      {read === 'failed' && open ? (
        <AppButton variant="secondary" onClick={onReload}>
          Reload
        </AppButton>
      ) : null}
      <AppReasonStep
        open={open}
        label="Why is it being reopened?"
        sentence={stepSentence(action, spec, submitterName)}
        button="Reopen"
        keepKey={REOPEN_KEY}
        blockedText={blockedText}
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
