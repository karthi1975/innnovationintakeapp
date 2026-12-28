/** The editor's side of the text boxes (`typing.ts`): what they started from, which keep words, when their words give way, and what became of a send. */
import { useCallback, useMemo, useRef, useState, type RefObject } from 'react';
import { moment, type ScreenVersion, type TypingApi } from './typing.ts';

/** What a box sent in one go: it waits for the sends, and is told the reason when one was refused. */
export interface Followed {
  sent: (send: Promise<unknown>) => void;
  refuse: (reason: string) => void;
}

export function useBoxes(screen: RefObject<ScreenVersion>) {
  const [kept, setKept] = useState(0);
  // How many times typing has begun in a box (a count only), for the line that tells about the past and goes when the person writes again.
  const [began, setBegan] = useState(0);
  const [resets, setResets] = useState<{ all: number; of: Record<string, number> }>({ all: 0, of: {} });
  const override = useRef<ScreenVersion | null>(null);
  const followed = useRef<Followed | null>(null);
  const keptIds = useRef(new Set<string>());
  const typing = useMemo<TypingApi>(
    () => ({
      snapshot: () => {
        setBegan((n) => n + 1);
        return screen.current;
      },
      withSeen: (version, run) => {
        override.current = version;
        try {
          return run();
        } finally {
          override.current = null;
        }
      },
      follow: async (run) => {
        const sends: Promise<unknown>[] = [];
        let why: string | null = null;
        followed.current = { sent: (send) => void sends.push(send), refuse: (reason) => void (why = reason) };
        try {
          run();
        } finally {
          followed.current = null;
        }
        await Promise.all(sends);
        return why;
      },
      keep: (id, on) => {
        if (on === keptIds.current.has(id)) return;
        if (on) keptIds.current.add(id);
        else keptIds.current.delete(id);
        setKept(keptIds.current.size);
      },
      resets: resets.all,
      resetsOf: (item) => Math.max(resets.all, resets.of[item] ?? 0),
    }),
    [resets, screen],
  );
  const replaceAll = useCallback((): void => setResets({ all: moment(), of: {} }), []);
  const replaceWords = useCallback((item: string, pressed: number): void => setResets((r) => ({ ...r, of: { ...r.of, [item]: pressed } })), []);
  return { typing, override, followed, keeping: kept > 0, began, replaceAll, replaceWords };
}
