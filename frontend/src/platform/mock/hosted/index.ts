export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

/**
 * Hosted test platform (ARCH-hosted-test 5.2). Reached only through the `@platform` alias in `vite --mode hosted`.
 * It is the mock platform with a site sign-in in front, the test-site banner, and no test controls page.
 */
import type { PlatformContract } from '../../types.ts';
import { usePersonaStore } from '../personaStore.ts';
import { getSession } from './accessApi.ts';
import { HostedAuthGate } from './HostedAuthGate.tsx';
import { HostedBanner } from './HostedBanner.tsx';
import { useHostedSession } from './sessionStore.ts';
import { HOSTED_WORDS } from './words.ts';

export * from '../index.ts';

export const PlatformAuthGate = HostedAuthGate;
export const PlatformBanner = HostedBanner;
export const PlatformTestControls: PlatformContract['PlatformTestControls'] = null;
export const platformDocumentTitle: PlatformContract['platformDocumentTitle'] = (title) => `${HOSTED_WORDS.titlePrefix}${title}`;

let checking = false;

/**
 * The api client calls this on any 401. Two different things can have ended: the site sign-in (the one hour ran out)
 * or the chosen person (unknown to the server). The session check tells them apart. A signed-out site goes to the
 * sign-in page and keeps the person, so signing in again returns to the same page and the same person; clearing the
 * person here would loop through the picker. The app under the page stays mounted (hidden) so typed answers survive.
 */
export const handleUnauthorized: PlatformContract['handleUnauthorized'] = (): void => {
  if (checking) return;
  // A deliberate sign out (or a session that already ended) is not "the hour ran out": a save still on its way is refused quietly.
  const now = useHostedSession.getState();
  if (now.leaving || now.phase === 'signedOut') return;
  checking = true;
  void getSession()
    .then((s) => {
      if (s.kind === 'signedOut') useHostedSession.getState().setSignedOut(true, true);
      else if (s.kind === 'signedIn') usePersonaStore.getState().clear();
      // 'unknown' (the check itself failed): leave everything as it is.
    })
    .finally(() => {
      checking = false;
    });
};
