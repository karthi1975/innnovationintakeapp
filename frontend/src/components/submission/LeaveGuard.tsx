/**
 * LeaveGuard: the leave-page warnings while anything is unsaved (D-38): the browser's own for a reload or
 * closing the tab, and ours for a link inside the app. Moving between steps of the same form is not leaving,
 * so only a change of page is stopped. Shared by the one-question form and the one-screen AI page.
 */
import { useEffect } from 'react';
import { useBlocker } from 'react-router';
import type { useAutosave } from '../../hooks/useAutosave.ts';
import { AppLeaveDialog } from './AppLeaveDialog.tsx';

export function LeaveGuard({ auto }: { auto: Pick<ReturnType<typeof useAutosave>, 'hasUnsaved' | 'unsaved'> }) {
  const blocker = useBlocker(({ currentLocation, nextLocation }) => auto.hasUnsaved() && currentLocation.pathname !== nextLocation.pathname);
  // The save that was holding the person here went through while the dialog was open: nothing is left to lose, so the
  // move they asked for goes ahead and the dialog does not go on saying "unsaved" (M14).
  useEffect(() => {
    if (blocker.state === 'blocked' && auto.unsaved === 0 && !auto.hasUnsaved()) blocker.proceed();
  }, [blocker, auto]);
  useEffect(() => {
    if (auto.unsaved === 0) return undefined;
    const warn = (e: BeforeUnloadEvent): void => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [auto.unsaved]);
  return blocker.state === 'blocked' ? <AppLeaveDialog open unsaved={Math.max(auto.unsaved, 1)} onStay={() => blocker.reset?.()} onLeave={() => blocker.proceed?.()} /> : null;
}
