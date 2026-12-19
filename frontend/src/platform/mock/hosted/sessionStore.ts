export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

import { create } from 'zustand';

/**
 * Whether this browser is signed in to the test site. Memory only: the real session is the server's cookie, and
 * nothing here is written to browser storage. `expiredNotice` is true only on the path where the session ended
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
  setSignedIn: (username) => set({ phase: 'signedIn', username, expiredNotice: false }),
  setSignedOut: (expired) => set({ phase: 'signedOut', username: null, expiredNotice: expired }),
}));
