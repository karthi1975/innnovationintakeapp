/**
 * useLeaveWarning: the one router blocker and the one tab-close warning, for whatever is unsaved on a page (ADR-S7). The router consults
 * only the LAST blocker that was registered and warns when there is more than one ("A router only supports one blocker at a time"),
 * so a page must have exactly one. `UnsavedGuard` is that one for staff pages; `LeaveGuard` is that one for the form.
 * Only a change of page is stopped: a new address on the same page (a step, a tab, a search) is not leaving.
 */
import { useEffect } from 'react';
import { useBlocker } from 'react-router';

export interface LeaveWarning {
  /** True while a move is held back and the person is being asked. */
  blocked: boolean;
  stay: () => void;
  leave: () => void;
}

/** `hasUnsaved` is read when a move is tried (live, never from an old render); `count` is what is unsaved now (0 = nothing). */
export function useLeaveWarning({ hasUnsaved, count }: { hasUnsaved: () => boolean; count: number }): LeaveWarning {
  const blocker = useBlocker(({ currentLocation, nextLocation }) => hasUnsaved() && currentLocation.pathname !== nextLocation.pathname);
  // What was holding the person here went away while the question was open (a save went through, the text was cleared): the move they
  // asked for goes ahead, and the question does not go on saying "unsaved" (M14).
  useEffect(() => {
    if (blocker.state === 'blocked' && count === 0 && !hasUnsaved()) blocker.proceed();
  }, [blocker, count, hasUnsaved]);
  useEffect(() => {
    if (count === 0) return undefined;
    const warn = (e: BeforeUnloadEvent): void => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [count]);
  return { blocked: blocker.state === 'blocked', stay: () => blocker.reset?.(), leave: () => blocker.proceed?.() };
}
