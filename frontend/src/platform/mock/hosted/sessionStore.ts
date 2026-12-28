export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

import { create } from 'zustand';
import { usePersonaStore } from '../personaStore.ts';

/** A tab-scoped flag, no personal data: "this tab was signed in". It lets a fresh load say the hour ended. */
export const SIGNED_IN_MARK_KEY = 'intake.hosted.signedIn';

/**
 * When the session ends, in milliseconds; no personal data. Kept for all tabs together, as the session's cookie is: signing in or out in one tab
 * changes it for the others, so a page never judges by a session that is long gone. It lets the page say "one hour" only when that is why.
 */
export const SESSION_END_KEY = 'intake.hosted.endsAt';
/** The server's time is given in whole seconds, and a request takes a moment: this close to the end counts as the end. */
const CLOSE_MS = 5000;

function markStore(): Storage | undefined {
  try {
    return globalThis.sessionStorage;
  } catch {
    return undefined;
  }
}

function endStore(): Storage | undefined {
  try {
    return globalThis.localStorage;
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
  keepEnd(null);
}

function keepEnd(endsAt: number | null): void {
  try {
    if (endsAt === null) endStore()?.removeItem(SESSION_END_KEY);
    else endStore()?.setItem(SESSION_END_KEY, String(endsAt));
  } catch {
    // Storage blocked: the end is not known, and the words stay neutral.
  }
}

function keptEnd(): number | null {
  try {
    const n = Number(endStore()?.getItem(SESSION_END_KEY) ?? 0);
    return n > 0 ? n : null;
  } catch {
    return null;
  }
}

/**
 * Whether this browser is signed in to the test site. The real session is the server's cookie; the only thing
 * written to browser storage is the signed-in flag (this tab) and the end time above (no name, no secret). `expiredNotice` is true only on the path where the session ended
 * while the person was using the site (it adds a line that says so: "after one hour" when `hourOver`, neutral words otherwise).
 */
export interface HostedSessionState {
  phase: 'checking' | 'signedIn' | 'signedOut';
  username: string | null;
  expiredNotice: boolean;
  /** The session's end had come when it was found over. False when it ended before that (a sign out in another tab) or the end is not known. */
  hourOver: boolean;
  /**
   * The site account (lower case) whose app is on screen, kept while the session has ended so the app can stay mounted
   * behind the sign-in page and the same account can carry on. Null when nothing is kept (a fresh load, a deliberate sign out).
   */
  lastAccount: string | null;
  /** True from the moment the person pressed Sign out: a refused request that is still on its way is not "the hour ran out". */
  leaving: boolean;
  setSignedIn: (username: string, endsAt?: number | null) => void;
  setEnd: (endsAt: number | null) => void;
  /** `keepApp`: the session ended under an open app; its state stays in memory, hidden, until the person signs in again. */
  setSignedOut: (expired: boolean, keepApp?: boolean) => void;
}

export const useHostedSession = create<HostedSessionState>((set, get) => ({
  phase: 'checking',
  username: null,
  expiredNotice: false,
  hourOver: false,
  lastAccount: null,
  leaving: false,
  setSignedIn: (username, endsAt = null) => {
    try {
      markStore()?.setItem(SIGNED_IN_MARK_KEY, '1');
    } catch {
      // Storage blocked: the flag is only a hint.
    }
    keepEnd(endsAt);
    set({ phase: 'signedIn', username, hourOver: false, expiredNotice: false, leaving: false, lastAccount: username.trim().toLowerCase() });
  },
  // An answer that comes after the session ended again belongs to nobody.
  setEnd: (endsAt) => {
    if (get().phase === 'signedIn') keepEnd(endsAt);
  },
  setSignedOut: (expired, keepApp = false) => {
    const end = keptEnd();
    const hourOver = expired && end !== null && Date.now() >= end - CLOSE_MS;
    set({ phase: 'signedOut', username: null, expiredNotice: expired, hourOver, lastAccount: keepApp ? get().lastAccount : null });
  },
}));
