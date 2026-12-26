/**
 * unsentWords: what was typed and had not reached the server when the request turned out to be sent. The form is gone then, so the words are
 * kept here until the person says Done (`UnsentWords`), by request. In memory only, never on the device (D-38).
 */
import { useCallback, useSyncExternalStore } from 'react';

export interface UnsentWord {
  questionId: string;
  label: string;
  text: string;
}

const kept = new Map<string, readonly UnsentWord[]>();
const listeners = new Set<() => void>();
const NONE: readonly UnsentWord[] = [];
const tell = (): void => listeners.forEach((l) => l());
const subscribe = (l: () => void): (() => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function keepUnsentWords(id: string, words: readonly UnsentWord[]): void {
  if (words.length === 0) return;
  kept.set(id, words);
  tell();
}

export function clearUnsentWords(id: string): void {
  if (kept.delete(id)) tell();
}

export function useUnsentWords(id: string): readonly UnsentWord[] {
  return useSyncExternalStore(
    subscribe,
    useCallback(() => kept.get(id) ?? NONE, [id]),
  );
}
