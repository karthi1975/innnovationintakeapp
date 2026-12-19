export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

import { create } from 'zustand';
import { usePersonaStore } from '../personaStore.ts';

/** A tab-scoped flag, no personal data: "this tab was signed in". It lets a fresh load say the hour ended. */
export const SIGNED_IN_MARK_KEY = 'intake.hosted.signedIn';

function markStore(): Storage | undefined {
  try {
    return globalThis.sessionStorage;
  } catch {
    return undefined;
  }
}

/** Whether this tab knew a session before: the flag, or a remembered person. */
export function sessionWasKnown(): boolean {
  try {
    return markStore()?.getItem(SIGNED_IN_MARK_KEY) === '1' || usePersonaStore.getState().personaId !== null;
  } catch {
    return usePersonaStore.getState().personaId !== null;
  }
}

/** A deliberate sign out: nothing is remembered, so the next sign-in page is plain. */
export function forgetSession(): void {
  try {
    markStore()?.removeItem(SIGNED_IN_MARK_KEY);
  } catch {
    // Storage blocked: nothing was kept.
  }
}

/**
 * Whether this browser is signed in to the test site. The real session is the server's cookie; the only thing
 * written to tab storage is the signed-in flag above (no name, no secret). `expiredNotice` is true only on the path where the session ended
 * while the person was using the site (it adds the "signed out after one hour" line).
 */
export interface HostedSessionState {
  phase: 'checking' | 'signedIn' | 'signedOut';
  username: string | null;
  expiredNotice: boolean;
  setSignedIn: (username: string) => void;
  setSignedOut: (expired: boolean) => void;
}

export const useHostedSession = create<HostedSessionState>((set) => ({
  phase: 'checking',
  username: null,
  expiredNotice: false,
  setSignedIn: (username) => {
    try {
      markStore()?.setItem(SIGNED_IN_MARK_KEY, '1');
    } catch {
      // Storage blocked: the flag is only a hint.
    }
    set({ phase: 'signedIn', username, expiredNotice: false });
  },
  setSignedOut: (expired) => set({ phase: 'signedOut', username: null, expiredNotice: expired }),
}));
