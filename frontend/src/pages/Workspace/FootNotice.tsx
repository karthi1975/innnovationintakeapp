/**
 * FootNotice: what went wrong with a step, said in the foot beside the button that was pressed, so it is in view at every size (QA F3):
 * a failure, "This request changed" with Reload, "Send or cancel the open step first", and the words of a step that cannot come back after a
 * reload (to copy). Each is announced as it appears.
 */
import { Textarea, makeStyles } from '@fluentui/react-components';
import { useLayoutEffect, useRef } from 'react';
import { AppButton, AppMessageBar } from '../../components/common/index.ts';
import { density, textStyle } from '../../theme/density.ts';
import { text } from '../../theme/semantic.ts';
import type { useCoordinatorDesk } from './useCoordinatorDesk.ts';

const useStyles = makeStyles({
  box: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field, minWidth: 0, paddingBottom: density.gap.field },
  muted: { ...textStyle.body, margin: 0, color: text.muted },
});

export function FootNotice({ d }: { d: ReturnType<typeof useCoordinatorDesk> }) {
  const styles = useStyles();
  const box = useRef<HTMLDivElement>(null);
  // Each time the page says "send or cancel the open step first" it is brought into view (at 390 wide the foot's notice can be below the screen).
  useLayoutEffect(() => {
    if (d.refusedSeq > 0) box.current?.scrollIntoView?.({ block: 'nearest' });
  }, [d.refusedSeq]);
  const changed = d.problem?.kind === 'changed';
  const failed = d.problem?.kind === 'error' ? d.problem : null;
  if (!d.refused && !changed && !failed && d.orphan === null) return null;
  return (
    <div ref={box} className={styles.box} data-foot-notice="">
      {d.refused ? (
        <p className={styles.muted} role="status">
          Send or cancel the open step first. What you wrote in it is kept.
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
