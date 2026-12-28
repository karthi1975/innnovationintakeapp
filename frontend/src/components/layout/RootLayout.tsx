import { Outlet } from 'react-router';
import { PlatformBanner, useCurrentUser } from '@platform';
import { SponsorProvider } from '../fields/index.ts';
import { sponsorService } from '../../services/sponsorService.ts';
import { useOpenedRowGuard } from '../../hooks/openedRow.ts';
import { isAdmin, isStaff, useMe } from '../../hooks/queries/useMe.ts';
import { roleLabelOf } from '../../platform/types.ts';
import { AppCommandBar } from '../command/index.ts';
import { AppShell, type AppShellNavItem } from './AppShell.tsx';

/** The design gallery is a developer page (D-55): it is linked from the mock banner only, not from the main navigation. */
const NAV: readonly AppShellNavItem[] = [{ to: '/', label: 'Home', alsoAt: ['/home'] }];
/** The intake team's start page is the work queue; their own requests stay one link away. */
const STAFF_NAV: readonly AppShellNavItem[] = [
  { to: '/', label: 'Work queue' },
  { to: '/home', label: 'My requests' },
];

/** An administrator also has the request-type catalog and the definition editor, and the approved sponsors. */
const ADMIN_NAV: readonly AppShellNavItem[] = [...STAFF_NAV, { to: '/admin', label: 'Request types' }, { to: '/admin/sponsors', label: 'Sponsors' }];

/** A reviewer of an IT domain gets that domain's review queue. */
const REVIEWER_NAV: AppShellNavItem = { to: '/domains', label: 'Domain queue' };

/** A domain reviewer who is not intake staff lands on the Domain queue at "/", so Home is its own address. */
const REVIEWER_HOME_NAV: readonly AppShellNavItem[] = [{ to: '/home', label: 'Home' }];

/** Route layout: the shared frame, with the platform's banner (mock-mode banner locally). */
export function RootLayout() {
  const user = useCurrentUser();
  const me = useMe();
  useOpenedRowGuard();
  const base = me.data && isAdmin(me.data.roles) ? ADMIN_NAV : me.data && isStaff(me.data.roles) ? STAFF_NAV : NAV;
  // A reviewer of an IT domain also has that domain's queue.
  // Such a person (not intake staff) starts on that queue, so their Home link goes to /home, not to "/".
  const nav = me.data && me.data.domains.length > 0 ? [...(base === NAV ? REVIEWER_HOME_NAV : base), REVIEWER_NAV] : base;
  // The control is there only for intake staff and a reviewer of an IT domain; for anybody else the header keeps its product name at every width.
  const canFind = me.data !== undefined && (isStaff(me.data.roles) || me.data.domains.length > 0);
  const pages = nav.map((n) => ({ to: n.to, label: n.label }));
  return (
    <AppShell
      banner={<PlatformBanner />}
      nav={nav}
      tools={canFind ? <AppCommandBar pages={pages} /> : undefined}
      user={user ? { name: user.displayName, roleLabel: roleLabelOf(user) } : undefined}
    >
      <SponsorProvider value={{ source: sponsorService, directoryForTesting: me.data?.capabilities.sponsorDirectoryForTesting === true }}>
        <Outlet />
      </SponsorProvider>
    </AppShell>
  );
}
