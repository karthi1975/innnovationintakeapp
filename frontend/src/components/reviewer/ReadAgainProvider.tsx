/**
 * ReadAgainProvider: the page's doubt about a write whose answer was lost, and the way to settle it. `keys` names the queries the page cannot be
 * trusted without; with them the provider is a PAGE: it registers as the write gate (no write leaves the browser while it is in doubt) and
 * only a successful read of those queries ends the doubt. Without `keys` (the whole app) it only gives the way to read, and holds nothing back.
 * `after` runs once they were read (the coordinator's page starts again from the fresh request, so its version is the server's).
 * One read at a time: Reload pressed twice shares the same read. A read that BEGAN before the last lost write never ends the doubt (the losses are counted
 * and compared when the read ends); a Reload after such a loss starts a read of its own, it does not share the older one.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { installWriteGate } from '../../services/writeGate.ts';
import { PageDoubtBanner } from './LostNotice.tsx';
import { readFresh, ReadAgainContext, type PageDoubt, type ReadState } from './answerLost.ts';

export function ReadAgainProvider({ keys, after, children }: { keys?: readonly (readonly unknown[])[]; after?: () => void; children: ReactNode }) {
  const qc = useQueryClient();
  const [doubt, setDoubt] = useState(false);
  const [state, setState] = useState<ReadState>('idle');
  const doubtNow = useRef(false);
  const reading = useRef<{ p: Promise<boolean>; at: number } | null>(null);
  const losses = useRef(0);
  const latest = useRef({ keys, after });
  useEffect(() => {
    latest.current = { keys, after };
  });
  const markLost = useCallback(() => {
    losses.current += 1;
    doubtNow.current = true;
    setDoubt(true);
  }, []);
  useEffect(() => {
    if (keys === undefined) return undefined;
    return installWriteGate({ inDoubt: () => doubtNow.current, lost: markLost });
  }, [keys, markLost]);
  const run = useCallback((): Promise<boolean> => {
    const at = losses.current;
    if (reading.current?.at === at) return reading.current.p;
    setState('reading');
    const mine: { p: Promise<boolean>; at: number } = { p: Promise.resolve(false), at };
    const current = (): boolean => reading.current === mine;
    mine.p = (async (): Promise<boolean> => {
      try {
        await readFresh(qc, latest.current.keys);
        // A write was lost while this read was under way: it began before that write, so it proves nothing about it. The doubt stays.
        if (losses.current !== at) {
          if (current()) setState('idle');
          return false;
        }
        latest.current.after?.();
        // The queries tell the page in the next turn: the doubt ends together with the fresh data being drawn, never before.
        await new Promise<void>((done) => setTimeout(done, 0));
        if (losses.current !== at) {
          if (current()) setState('idle');
          return false;
        }
        doubtNow.current = false;
        setDoubt(false);
        setState('idle');
        return true;
      } catch {
        if (current()) setState('failed');
        return false;
      } finally {
        if (current()) reading.current = null;
      }
    })();
    reading.current = mine;
    return mine.p;
  }, [qc]);
  const [notices, setNotices] = useState(0);
  const addNotice = useCallback(() => {
    setNotices((n) => n + 1);
    return () => setNotices((n) => n - 1);
  }, []);
  const value = useMemo<PageDoubt>(() => ({ page: keys !== undefined, doubt, state, run, markLost, notices, addNotice }), [keys, doubt, state, run, markLost, notices, addNotice]);
  return (
    <ReadAgainContext.Provider value={value}>
      {keys !== undefined ? <PageDoubtBanner /> : null}
      {children}
    </ReadAgainContext.Provider>
  );
}
