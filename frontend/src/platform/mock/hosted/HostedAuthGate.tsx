export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

import { PortalMountNodeProvider, Text, useThemeClassName } from '@fluentui/react-components';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { announceSignedBackIn, SessionBehindContext } from '../../../hooks/useAutosaveSession.ts';
import { MockAuthGate } from '../MockAuthGate.tsx';
import { getSession } from './accessApi.ts';
import { HostedBanner } from './HostedBanner.tsx';
import { sessionWasKnown, useHostedSession } from './sessionStore.ts';
import { SignInPage } from './SignInPage.tsx';
import { HOSTED_WORDS } from './words.ts';

/**
 * Site sign-in first, then the person picker (ARCH-hosted-test 4, 5.2). The sign-in page is drawn in place, so the
 * address and the chosen person are kept and the person lands back where they were after signing in again.
 *
 * When the hour ends under an open page, the app stays mounted but hidden and inert behind the sign-in page: what the
 * person typed since the last save lives only in that page's memory (never in browser storage, D-38), and unmounting
 * it would lose it. Signing in again as the same site account shows it again and the waiting save is sent. Another
 * account, or a deliberate sign out, drops the app and empties the cache, so nobody sees the last person's data.
 */
export function HostedAuthGate({ children }: { children: ReactNode }) {
  const phase = useHostedSession((s) => s.phase);
  const expired = useHostedSession((s) => s.expiredNotice);
  const byHour = useHostedSession((s) => s.hourOver);
  const lastAccount = useHostedSession((s) => s.lastAccount);
  const queryClient = useQueryClient();
  // A new number starts the app afresh (another account signed in).
  const [epoch, setEpoch] = useState(0);
  // Dialogs, menus and popovers of the app are drawn into this node, inside the wrapper that goes hidden and inert, so
  // an open modal (and its backdrop and focus trap) goes behind the sign-in page with the rest of the app.
  const [portal, setPortal] = useState<{ epoch: number; node: HTMLElement } | null>(null);
  const themeClass = useThemeClassName();
  // Where the cursor was in the app when the session ended, so it is back there after the same account signs in again.
  const lastFocus = useRef<Element | null>(null);
  const giveFocusBack = useRef(false);
  useEffect(() => {
    if (useHostedSession.getState().phase !== 'checking') return;
    let live = true;
    void getSession().then((s) => {
      if (!live) return;
      if (s.kind === 'signedIn') useHostedSession.getState().setSignedIn(s.username, s.endsAt);
      else useHostedSession.getState().setSignedOut(sessionWasKnown());
    });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (phase !== 'signedIn' || !giveFocusBack.current) return;
    giveFocusBack.current = false;
    const el = lastFocus.current;
    // A dialog that opens again takes the cursor itself; otherwise the person is back where they were.
    if (el instanceof HTMLElement && el.isConnected && !document.querySelector('[role="alertdialog"], [role="dialog"]')) el.focus();
  }, [phase]);

  const keepApp = phase === 'signedOut' && expired && lastAccount !== null;
  const showApp = phase === 'signedIn' || keepApp;
  const behind = phase !== 'signedIn';

  const signedIn = (name: string): void => {
    // Signing in does not say when the new session ends: asked once, so that the page can later say why it ended.
    void getSession().then((s) => {
      if (s.kind === 'signedIn') useHostedSession.getState().setEnd(s.endsAt);
    });
    if (keepApp && lastAccount === name.trim().toLowerCase()) {
      // The same account: nothing is emptied, so the open page keeps its answers; the waiting save goes now.
      giveFocusBack.current = true;
      useHostedSession.getState().setSignedIn(name);
      announceSignedBackIn();
      return;
    }
    queryClient.clear();
    setEpoch((n) => n + 1);
    useHostedSession.getState().setSignedIn(name);
  };

  return (
    <>
      {phase === 'checking' ? (
        <>
          <HostedBanner />
          <Text role="status">Checking your sign-in...</Text>
        </>
      ) : phase === 'signedOut' ? (
        <>
          <HostedBanner />
          <SignInPage expired={expired} byHour={byHour} kept={keepApp} onSignedIn={signedIn} />
        </>
      ) : null}
      {showApp ? (
        // `hidden` removes it from sight and from the tab order, `inert` from every other way in (find, assistive technology).
        <div key={epoch} hidden={behind} inert={behind} onFocusCapture={(e) => { if (!behind) lastFocus.current = e.target as Element; }}>
          {/* The app is drawn once its own portal node exists, so no dialog can ever open outside the wrapper. */}
          {portal?.epoch === epoch ? (
            <PortalMountNodeProvider value={portal.node}>
              <SessionBehindContext.Provider value={behind}>
                <MockAuthGate banner={<HostedBanner />} titlePrefix={HOSTED_WORDS.titlePrefix}>
                  {children}
                </MockAuthGate>
              </SessionBehindContext.Provider>
            </PortalMountNodeProvider>
          ) : null}
          <div ref={(node) => {
              if (node) setPortal((p) => (p?.node === node ? p : { epoch, node }));
            }} className={themeClass} />
        </div>
      ) : null}
    </>
  );
}
