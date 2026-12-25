/** LostNotice: what a step says when its answer was lost. It may have been done: Reload reads the page again, and what was typed stays. */
import { AppButton, AppMessageBar } from '../common/index.ts';
import { isLostText, useReadAgain, type ReadState } from './answerLost.ts';

export const LOST_TITLE = 'We could not tell whether it was done.';

/** `what` names the step when "done" is too little ("signed off"). */
export function LostNotice({ state, onReload, what = 'done' }: { state: ReadState; onReload: () => void; what?: string }) {
  return (
    <div role="alert">
      <AppMessageBar intent="warning" title={`We could not tell whether it was ${what}.`}>
        {state === 'failed'
          ? `The page could not be read yet, so it is still not known whether it was ${what}. Reload to try again. What you wrote stays.`
          : state === 'reading'
            ? 'Reading the page again…'
            : `The connection was lost or the server did not answer clearly, so it may have been ${what}. Reload to see what happened. What you wrote stays.`}{' '}
        {state === 'reading' ? null : (
          <AppButton variant="secondary" onClick={onReload}>
            Reload
          </AppButton>
        )}
      </AppMessageBar>
    </div>
  );
}

/**
 * PanelProblem: the problem line of a panel that does one write at a time. A refusal says it was not done, with the reason. A lost answer says it
 * could not tell, with a Reload that reads the page again (what is typed anywhere stays) and then clears the line, so the person can go on.
 */
export function PanelProblem({ problem, notDone, intent = 'warning', what = 'done', onClear }: { problem: string; notDone: string; intent?: 'warning' | 'error'; what?: string; onClear: () => void }) {
  const again = useReadAgain();
  if (isLostText(problem)) return <LostNotice what={what} state={again.state} onReload={() => void again.run().then((ok) => ok && onClear())} />;
  return (
    <div role="alert">
      <AppMessageBar intent={intent} title={notDone}>
        {problem}
      </AppMessageBar>
    </div>
  );
}
