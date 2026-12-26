/** SendNotice: why Send did not go through, or that it is not known. It is brought into view: Send may be at the other end of the page. */
import { useEffect, useRef } from 'react';
import { AppMessageBar } from '../common/index.ts';
import type { ReadState } from '../reviewer/answerLost.ts';
import { LostNotice } from '../reviewer/LostNotice.tsx';
import type { SendProblem } from './useSend.ts';

export interface SendNoticeProps {
  problem: SendProblem | null;
  reading: ReadState;
  onReload: () => void;
  /** Reload is the one main button: for a page whose Send is unavailable while it is not known. */
  strong?: boolean;
}

export function SendNotice({ problem, reading, onReload, strong = false }: SendNoticeProps) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!problem) return undefined;
    const show = (): void => ref.current?.scrollIntoView?.({ block: 'center' });
    show();
    // The bar takes its full height a moment after it is drawn, and at the end of the page there was no room to scroll further before that.
    const again = setTimeout(show, 100);
    return () => clearTimeout(again);
  }, [problem]);
  if (problem === null) return null;
  return (
    <div ref={ref}>
      {problem.kind === 'lost' ? <LostNotice what="sent" earlier={!problem.own} state={reading} strong={strong} onReload={onReload} /> : null}
      {problem.kind === 'offline' ? (
        <AppMessageBar intent="warning" title="You are offline, so nothing was sent.">
          Your answers stay on this page. Send again when you are connected.
        </AppMessageBar>
      ) : null}
      {problem.kind === 'refused' ? (
        <AppMessageBar intent="error" title="Your request was not sent.">
          {problem.text}
        </AppMessageBar>
      ) : null}
    </div>
  );
}
