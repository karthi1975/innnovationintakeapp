/**
 * UnsavedGuard: ONE leave warning for a page (ADR-S7). It wraps the page; every box that can hold text that is not saved yet reports
 * to it with `useUnsaved(name, isUnsaved)`. It then warns, once, for a link or the back button inside the app and for closing the tab,
 * and says in words what would be lost ("Your reason and your note are not saved.").
 *
 *   <UnsavedGuard>
 *     ...the page...            // somewhere inside: useUnsaved('reason', reason.trim() !== '')
 *   </UnsavedGuard>
 *
 * Why one: the router uses only the last blocker that was registered and warns when there are several (checked in react-router 8.5.4,
 * `shouldBlockNavigation`), so a warning in each box would break as soon as two boxes are open. The text is never kept in browser
 * storage (D-38): the warning is the only protection, and "Leave" gives the text up.
 */
import { createContext, useContext, useLayoutEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { AppLeaveDialog } from '../../submission/AppLeaveDialog.tsx';
import { useLeaveWarning } from './useLeaveWarning.ts';

interface Entry {
  unsaved: boolean;
  /** How many things are unsaved in this entry (the form's answers); 1 for a box. */
  count: number;
}
interface Store {
  set: (name: string, entry: Entry) => void;
  remove: (name: string) => void;
}
const GuardContext = createContext<Store | null>(null);

/** True inside an `UnsavedGuard`: a part that has its own warning (the form's) reports here instead of adding a second blocker. */
export const useInsideGuard = (): boolean => useContext(GuardContext) !== null;

/**
 * Report whether a box holds text that is not saved. `name` is the thing in plain words, without "your": "reason", "note", "comment". It is
 * said back to the person ("Your reason is not saved."). Outside an `UnsavedGuard` this does nothing.
 */
export function useUnsaved(name: string, isUnsaved: boolean, count = 1): void {
  const store = useContext(GuardContext);
  useLayoutEffect(() => {
    store?.set(name, { unsaved: isUnsaved, count: isUnsaved ? count : 0 });
  }, [store, name, isUnsaved, count]);
  useLayoutEffect(() => () => store?.remove(name), [store, name]);
}

/** What the boxes have said so far. `names` is replaced (never changed) on each change, so React can tell when it is new. */
function createStore() {
  const entries = new Map<string, Entry>();
  const listeners = new Set<() => void>();
  let names: readonly string[] = [];
  const changed = (): void => {
    names = [...entries].filter(([, e]) => e.unsaved).map(([name]) => name);
    listeners.forEach((l) => l());
  };
  return {
    set: (name: string, entry: Entry): void => {
      const was = entries.get(name);
      if (was && was.unsaved === entry.unsaved && was.count === entry.count) return;
      entries.set(name, entry);
      changed();
    },
    remove: (name: string): void => {
      if (entries.delete(name)) changed();
    },
    subscribe: (l: () => void): (() => void) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    names: (): readonly string[] => names,
    hasUnsaved: (): boolean => names.length > 0,
  };
}
const noNames: readonly string[] = [];

export function UnsavedGuard({ children }: { children: ReactNode }) {
  const [store] = useState(createStore);
  const names = useSyncExternalStore(store.subscribe, store.names, () => noNames);
  const warning = useLeaveWarning({ hasUnsaved: store.hasUnsaved, count: names.length });
  return (
    <GuardContext.Provider value={store}>
      {children}
      <AppLeaveDialog open={warning.blocked} names={names} unsaved={Math.max(names.length, 1)} onStay={warning.stay} onLeave={warning.leave} />
    </GuardContext.Provider>
  );
}
