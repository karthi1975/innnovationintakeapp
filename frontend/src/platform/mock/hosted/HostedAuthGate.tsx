export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

import { Text } from '@fluentui/react-components';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, type ReactNode } from 'react';
import { MockAuthGate } from '../MockAuthGate.tsx';
import { getSession } from './accessApi.ts';
import { HostedBanner } from './HostedBanner.tsx';
import { sessionWasKnown, useHostedSession } from './sessionStore.ts';
import { SignInPage } from './SignInPage.tsx';
import { HOSTED_WORDS } from './words.ts';

/**
 * Site sign-in first, then the person picker (ARCH-hosted-test 4, 5.2). The sign-in page is drawn in place, so the
 * address and the chosen person are kept and the person lands back where they were after signing in again.
 */
export function HostedAuthGate({ children }: { children: ReactNode }) {
  const phase = useHostedSession((s) => s.phase);
  const expired = useHostedSession((s) => s.expiredNotice);
  const queryClient = useQueryClient();
  useEffect(() => {
    if (useHostedSession.getState().phase !== 'checking') return;
    let live = true;
    void getSession().then((s) => {
      if (!live) return;
      if (s.kind === 'signedIn') useHostedSession.getState().setSignedIn(s.username);
      else useHostedSession.getState().setSignedOut(sessionWasKnown());
    });
    return () => {
      live = false;
    };
  }, []);

  if (phase === 'checking') {
    return (
      <>
        <HostedBanner />
        <Text role="status">Checking your sign-in...</Text>
      </>
    );
  }
  if (phase === 'signedOut') {
    return (
      <>
        <HostedBanner />
        <SignInPage
          expired={expired}
          onSignedIn={(name) => {
            queryClient.clear();
            useHostedSession.getState().setSignedIn(name);
          }}
        />
      </>
    );
  }
  return (
    <MockAuthGate banner={<HostedBanner />} titlePrefix={HOSTED_WORDS.titlePrefix}>
      {children}
    </MockAuthGate>
  );
}
