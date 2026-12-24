import { createContext, useContext } from 'react';

/**
 * The one signal between the sign-in gate and autosave: the person signed in again as the same user, so a save that
 * was refused because the session had ended can be tried again at once. Nothing is stored; a save in memory waits.
 */
const listeners = new Set<() => void>();

/** Called by the sign-in gate after the same site account signed in again. */
export function announceSignedBackIn(): void {
  for (const listener of [...listeners]) listener();
}

/** Autosave listens; the returned function stops it. */
export function onSignedBackIn(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * True while the app is hidden behind the sign-in page (the session ended). Every dialog of the app really closes then
 * (`AppDialog`): a hidden dialog is still an active modal to the browser's focus trap, which would take the cursor away from
 * the sign-in fields. The dialog's own state (a typed reason) lives above it and survives; it opens again afterwards.
 */
export const SessionBehindContext = createContext(false);
export const useSessionBehind = (): boolean => useContext(SessionBehindContext);
