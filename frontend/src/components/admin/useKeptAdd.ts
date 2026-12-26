/**
 * What a person begins in an "Add" box (words, or a choice from a list) before they press its button. It is kept for the item like words that fail
 * their check (`keptWords.ts`), so another item can be opened in between. It is forgotten when it is added, emptied, or replaced by the person's choice
 * (discard, "See theirs").
 */
import { useEffect, useState } from 'react';
import { useKept } from './keptWords.ts';
import { useTypingApi } from './typing.ts';

export interface KeptAdd<T> {
  value: T;
  change: (next: T) => void;
  /** `sent` was added: the box starts again from `next`, unless the person began something else while it was being saved. */
  added: (next: T, sent?: T) => void;
}

/** The same but for spaces at the ends. The message of a check (`problem`) is not something a person began. */
const said = (value: unknown): string => JSON.stringify(value, (key, v: unknown) => (key === 'problem' ? undefined : typeof v === 'string' ? v.trim() : v));

/** `fits` says whether what was kept can still be added (a chosen question may be gone); when it cannot, the box starts empty. */
export function useKeptAdd<T>(field: string, empty: T, fits: (value: T) => boolean = () => true): KeptAdd<T> {
  const { first, now: keptNow, stays, keep, forget } = useKept<T>(`add ${field}`);
  const { resets } = useTypingApi();
  const [start, setStart] = useState(empty);
  const [now, setNow] = useState(first ?? empty);
  const [shownAt, setShownAt] = useState(resets);
  if (shownAt !== resets) {
    setShownAt(resets);
    if (!stays()) {
      setStart(empty);
      setNow(empty);
    }
  }
  const gone = !fits(now);
  useEffect(() => {
    if (gone) forget();
  }, [gone, forget]);
  return {
    value: gone ? empty : now,
    change: (next) => {
      setNow(next);
      if (said(next) === said(start)) forget();
      else keep(next);
    },
    added: (next, sent) => {
      const same = (v: T): boolean => sent === undefined || said(v) === said(sent);
      setStart(next);
      setNow((v) => (same(v) ? next : v));
      const words = keptNow();
      if (words !== undefined && same(words)) forget();
    },
  };
}
