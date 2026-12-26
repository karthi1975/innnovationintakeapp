/** LostNotice: what a step says when its answer was lost. It may have been done: Reload reads the page again, and what was typed stays. */
import { makeStyles } from '@fluentui/react-components';
import { AppButton, AppMessageBar } from '../common/index.ts';
import { isLostText, useReadAgain, useRegisterNotice, type ReadState } from './answerLost.ts';

const useStyles = makeStyles({ root: { outlineStyle: 'none' } });

export const LOST_TITLE = 'We could not tell whether it was done.';

/** `what` names the step when "done" is too little ("signed off"). */
export function LostNotice({
  state,
  onReload,
  what = 'done',
  earlier = false,
  register = true,
  strong = false,
}: {
  state: ReadState;
  onReload: () => void;
  what?: string;
  earlier?: boolean;
  register?: boolean;
  /** Reload is the page's one main button: for a page whose own main button waits meanwhile. */
  strong?: boolean;
}) {
  const styles = useStyles();
  useRegisterNotice(register);
  return (
    <div role="alert" tabIndex={-1} data-lost-notice="" className={styles.root}>
      <AppMessageBar intent="warning" title={earlier ? 'An earlier step may have been done. Reload first.' : `We could not tell whether it was ${what}.`}>
        {state === 'failed'
          ? `The page could not be read yet, so it is still not known whether it was ${earlier ? 'done' : what}. Nothing else is sent until it is. Reload to try again. What you wrote stays.`
          : state === 'reading'
            ? 'Reading the page again…'
            : `The connection was lost or the server did not answer clearly, so it may have been ${what}. Reload to see what happened. What you wrote stays.`}{' '}
        {state === 'reading' ? null : (
          <AppButton variant={strong ? 'primary' : 'secondary'} onClick={onReload}>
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
export function PanelProblem({
  problem,
  notDone,
  intent = 'warning',
  what = 'done',
  onClear,
}: {
  problem: string | null;
  notDone: string;
  intent?: 'warning' | 'error';
  what?: string;
  onClear: () => void;
}) {
  const again = useReadAgain();
  // With a page above, the doubt is the page's: the panel says it whether this panel lost the answer or another step did, and says nothing once it is over.
  const own = problem !== null && isLostText(problem);
  // Another step lost its answer: that step (or the page's one line) says it with Reload; this panel's buttons are only held back.
  if (again.page && again.doubt && !own) return null;
  if (again.page ? again.doubt : own) {
    return <LostNotice what={what} state={again.state} onReload={() => void again.run().then((ok) => ok && onClear())} />;
  }
  if (problem === null || isLostText(problem)) return null;
  return (
    <div role="alert">
      <AppMessageBar intent={intent} title={notDone}>
        {problem}
      </AppMessageBar>
    </div>
  );
}

/**
 * PageDoubtBanner: the page is in doubt about a write and no notice beside a step says so (a quiet action, a panel without a box): the page says
 * it once, with Reload. It never repeats what a step already says.
 */
export function PageDoubtBanner() {
  const again = useReadAgain();
  if (!again.page || !again.doubt || again.notices > 0) return null;
  return <LostNotice earlier register={false} state={again.state} onReload={() => void again.run()} />;
}
