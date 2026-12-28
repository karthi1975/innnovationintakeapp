/**
 * FootNotice: what went wrong with a step, said in the foot beside the button that was pressed, so it is in view at every size (QA F3):
 * a failure, "This request changed" with Reload, "Send or cancel the open step first", and the words of a step that cannot come back after a
 * reload (to copy). Each is announced as it appears.
 */
import { Textarea, makeStyles, mergeClasses } from '@fluentui/react-components';
import type { WorkspaceView } from '@intake/shared/api/workspace';
import { useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { AppButton, AppMessageBar } from '../../components/common/index.ts';
import { useUnsaved } from '../../components/layout/unsaved/index.ts';
import { STAYS } from '../../hooks/useShowsMessages.ts';
import { useReadAgain } from '../../components/reviewer/answerLost.ts';
import { useStepWords } from '../../components/reviewer/index.ts';
import { LostNotice } from '../../components/reviewer/LostNotice.tsx';
import { density, media, textStyle } from '../../theme/density.ts';
import { surface, text } from '../../theme/semantic.ts';
import { HeldWords, useHeldKeys } from './HeldWords.tsx';
import type { useCoordinatorDesk } from './useCoordinatorDesk.ts';
import type { DeskStep } from './useDeskStep.ts';

const useStyles = makeStyles({
  box: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field, minWidth: 0, paddingBottom: density.gap.field },
  // The foot is short and scrolls inside itself: "This request changed" and its Reload stay at its top, the open step scrolls under them.
  stays: { [media.desk]: { position: 'sticky', top: 0, zIndex: 1, backgroundColor: surface.card } },
  muted: { ...textStyle.body, margin: 0, color: text.muted },
});

const OPEN_STEP = 'Send or cancel the open step first. What you wrote in it is kept.';
const HELD_LINES = 'Open or delete the words above first. Nothing was sent.';

export function FootNotice({ d, view, step }: { d: ReturnType<typeof useCoordinatorDesk>; view: WorkspaceView; step: DeskStep }) {
  const styles = useStyles();
  const words = useStepWords();
  // The refusal names what holds it back: an open step with words, or else the words left behind (the line above it).
  const inOpen = useSyncExternalStore(
    words?.subscribe ?? ((): (() => void) => () => undefined),
    () => words?.openTyped() ?? false,
    () => false,
  );
  const held = useHeldKeys().length > 0;
  const box = useRef<HTMLDivElement>(null);
  // Each time the page says "send or cancel the open step first" it is brought into view (at 390 wide the foot's notice can be below the screen).
  useLayoutEffect(() => {
    if (d.refusedSeq > 0) box.current?.scrollIntoView?.({ block: 'nearest' });
  }, [d.refusedSeq]);
  useUnsaved('text to copy', d.orphan !== null); // words shown to be copied are lost by leaving the page, until Done
  const changed = d.problem?.kind === 'changed';
  const failed = d.problem?.kind === 'error' ? d.problem : null;
  const again = useReadAgain();
  // A press that was held back (or lost its answer) says it here; a box step says it in its own box. Once the page has been read again nothing is left to say.
  const lost = d.problem?.kind === 'lost' && (!again.page || (again.doubt && d.open.kind === 'none')); // an open step with a box says it in its own box
  const refusal = d.refused && (inOpen || held);
  if (!refusal && !changed && !failed && !lost && d.orphan === null && !held) return null;
  // Only that one short message stays; words to copy can be long, and would leave no room under them.
  const stays = changed && !refusal && !held && d.orphan === null;
  return (
    <div ref={box} className={mergeClasses(styles.box, stays && styles.stays)} data-foot-notice="" {...(stays ? { [STAYS]: '' } : {})}>
      <HeldWords d={d} view={view} step={step} />
      {refusal ? (
        <p className={styles.muted} role="status">
          {inOpen ? OPEN_STEP : HELD_LINES}
        </p>
      ) : null}
      {changed ? (
        <div role="alert">
          <AppMessageBar intent="warning" title="This request changed. Reload to see what is new.">
            Someone else changed it after you opened it. Nothing you did was lost, and nothing was done twice. What you typed in the open step comes back with it.{' '}
            <AppButton variant="secondary" onClick={d.reload}>
              Reload
            </AppButton>
          </AppMessageBar>
        </div>
      ) : null}
      {lost ? <LostNotice earlier={d.problem?.kind !== 'lost'} state={again.state} onReload={() => void again.run().then((ok) => ok && d.setProblem(null))} /> : null}
      {failed ? (
        <div role="alert">
          <AppMessageBar intent="error" title={failed.title}>
            {failed.text}
          </AppMessageBar>
        </div>
      ) : null}
      {d.orphan !== null ? (
        <div role="status">
          <AppMessageBar intent="info" title="That step is no longer here. Your words, so that you can copy them:">
            <Textarea readOnly value={d.orphan} rows={3} aria-label="Your words" />{' '}
            <AppButton variant="secondary" onClick={d.clearOrphan}>
              Done
            </AppButton>
          </AppMessageBar>
        </div>
      ) : null}
    </div>
  );
}
