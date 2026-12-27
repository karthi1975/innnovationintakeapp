/**
 * AppShell: the frame every screen shares (HCI Consistency): optional banner above the header,
 * header (product name, save status, user), main navigation, skip link and the main landmark.
 * Layout lives in Griffel; no className is ever put on FluentProvider.
 */
import { Text, makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import type { ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router';
import { brand } from '../../theme/colors.ts';
import uhealthLogo from '../../assets/uhealth-logo.svg';
import { AppBadge } from '../common/AppBadge.tsx';
import { pad, radius } from '../common/styles.ts';
import { density, media, textStyle } from '../../theme/density.ts';

export interface AppShellNavItem {
  to: string;
  label: string;
  /** Other addresses that are this same page: the tab is current there too. */
  alsoAt?: readonly string[];
}

export interface AppShellProps {
  /** Rendered above the header (for example the mock-mode banner). */
  banner?: ReactNode;
  nav?: readonly AppShellNavItem[];
  /** Save status or similar, shown in the header. */
  status?: ReactNode;
  /** A control that is always in sight in the header (the command bar's), between the links and the person. */
  tools?: ReactNode;
  user?: { name: string; roleLabel: string } | undefined;
  children: ReactNode;
}

const useStyles = makeStyles({
  root: {
    minHeight: '100vh',
    display: 'flex',
    flexDirection: 'column',
    backgroundColor: brand.background,
    color: brand.bodyText,
    ...textStyle.body,
    // A page that fills the window (it marks its root with `data-fill-window`) gets exactly the room under the header; its panes scroll, not the page.
    [media.workspace]: { ':has([data-fill-window])': { height: ['100vh', '100dvh'], minHeight: '0' } },
  },
  skip: {
    // Off the top of the page until it is focused, then in view: a transform, so no pixel length is needed.
    position: 'absolute',
    left: tokens.spacingHorizontalM,
    top: tokens.spacingVerticalM,
    transform: 'translateY(-300%)',
    ':focus': { transform: 'none', zIndex: 1000, backgroundColor: brand.white, color: brand.bodyText, ...pad(density.pad.rowV, density.pad.cardH) },
  },
  // The predecessor's treatment, made compact (D-55): a white, sticky bar no taller than 48, with the
  // University of Utah Health lockup, a divider and an uppercase product name. A thin red rule ties it to the brand.
  // Sticky from 720 px. On a phone the header is three rows high and would cover much of the page: there it scrolls away with the page.
  header: {
    position: 'static',
    [media.notNarrow]: { position: 'sticky', top: 0, zIndex: 100 },
    boxSizing: 'border-box',
    minHeight: density.size.header,
    backgroundColor: brand.white,
    borderTopWidth: tokens.strokeWidthThick,
    borderTopStyle: 'solid',
    borderTopColor: brand.red,
    borderBottomWidth: tokens.strokeWidthThin,
    borderBottomStyle: 'solid',
    borderBottomColor: brand.saltFlat,
  },
  // Zero height, at the header's lower edge (past its border): the line that stays under a page's title hangs from here (AppPageTitle).
  // On a phone the header is not sticky, so the line that stays hangs from the top of the window instead.
  staySlot: {
    position: 'fixed',
    zIndex: 100,
    left: 0,
    right: 0,
    top: 0,
    height: 0,
    [media.notNarrow]: { position: 'absolute', zIndex: 'auto', top: '100%', marginTop: tokens.strokeWidthThin },
  },
  headerInner: {
    display: 'flex',
    alignItems: 'center',
    columnGap: density.gap.section,
    minHeight: `calc(${density.size.header} - ${tokens.strokeWidthThick} - ${tokens.strokeWidthThin})`,
    width: '100%',
    maxWidth: density.width.page,
    marginLeft: 'auto',
    marginRight: 'auto',
    boxSizing: 'border-box',
    ...pad('0', density.pad.cardH),
    // Wrapped to two rows: room above the logo (it touched the red rule) and between the rows. Nothing at the bottom: the current-page line sits on the header's edge.
    [media.narrow]: { flexWrap: 'wrap', rowGap: density.gap.inline, paddingTop: density.gap.inline },
  },
  brand: { display: 'flex', alignItems: 'center', columnGap: density.gap.inline },
  logo: { height: density.size.logo, width: 'auto' },
  divider: { width: tokens.strokeWidthThin, height: density.size.dot, backgroundColor: brand.saltFlat },
  product: {
    ...textStyle.small,
    fontWeight: tokens.fontWeightSemibold,
    color: brand.slateGray,
    textTransform: 'uppercase',
    letterSpacing: '0.08em',
    whiteSpace: 'nowrap',
  },
  // The links wrap onto a second line rather than push the page sideways (an administrator has four at 320 px).
  nav: { display: 'flex', flexWrap: 'wrap', minWidth: 0, columnGap: density.gap.tight, flexGrow: 1, [media.narrow]: { order: 2 } },
  navLink: {
    display: 'inline-flex',
    alignItems: 'center',
    minHeight: density.size.control,
    color: brand.bodyText,
    textDecorationLine: 'none',
    fontWeight: tokens.fontWeightRegular,
    borderBottomWidth: tokens.strokeWidthThick,
    borderBottomStyle: 'solid',
    borderBottomColor: 'transparent',
    ...pad('0', density.pad.rowH),
    ':hover': { color: brand.red },
    ':focus-visible': { outlineWidth: tokens.strokeWidthThicker, outlineStyle: 'solid', outlineColor: brand.red },
  },
  navLinkCurrent: { fontWeight: tokens.fontWeightBold, color: brand.red, borderBottomColor: brand.red },
  status: { backgroundColor: brand.background, color: brand.bodyText, ...pad(density.gap.tight, density.pad.rowH), ...radius(tokens.borderRadiusCircular) },
  // With the command control in the header, the words "Innovation Intake" (the logo says whose it is) make room for it below 1024 px.
  makeRoom: { [media.belowWide]: { display: 'none' } },
  // On a phone the control sits at the end of the first line, beside the logo; the person stays with the links.
  trailing: { display: 'flex', alignItems: 'center', flexShrink: 0, columnGap: density.gap.inline, [media.narrow]: { display: 'contents' } },
  tools: { display: 'flex', alignItems: 'center', flexShrink: 0, [media.narrow]: { order: 1, marginInlineStart: 'auto' } },
  user: { display: 'flex', alignItems: 'center', columnGap: density.gap.inline, [media.narrow]: { order: 3 } },
  userName: { fontWeight: tokens.fontWeightSemibold, whiteSpace: 'nowrap' },
  main: {
    flexGrow: 1,
    width: '100%',
    maxWidth: density.width.page,
    boxSizing: 'border-box',
    alignSelf: 'center',
    ...pad(density.gap.section, density.pad.cardH),
    outlineStyle: 'none',
    [media.workspace]: { ':has(> [data-fill-window])': { minHeight: 0, display: 'flex', flexDirection: 'column' } },
  },
});

export function AppShell({ banner, nav = [], status, tools, user, children }: AppShellProps) {
  const styles = useStyles();
  const { pathname } = useLocation();
  return (
    <div className={styles.root}>
      <a className={styles.skip} href="#main-content">
        Skip to main content
      </a>
      {banner}
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <div className={styles.brand}>
            <img src={uhealthLogo} alt="University of Utah Health" className={styles.logo} />
            <span className={mergeClasses(styles.divider, tools ? styles.makeRoom : undefined)} aria-hidden="true" />
            <Text className={mergeClasses(styles.product, tools ? styles.makeRoom : undefined)}>Innovation Intake</Text>
          </div>
          <nav aria-label="Main" className={styles.nav}>
            {nav.map((item) => (
              <NavLink
                key={item.to}
                // On one of its other addresses the link is to where the person is, so it is the current page.
                to={item.alsoAt?.includes(pathname) ? pathname : item.to}
                end
                className={({ isActive }) => mergeClasses(styles.navLink, isActive && styles.navLinkCurrent)}
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
          {status ? <div className={styles.status}>{status}</div> : null}
          {/* The control and the person are one group, so that the control never makes the person wrap onto a line of their own. */}
          <div className={styles.trailing}>
            {tools ? <div className={styles.tools}>{tools}</div> : null}
            {user ? (
              <div className={styles.user}>
                <Text className={styles.userName}>{user.name}</Text>
                <AppBadge variant="neutral">{user.roleLabel}</AppBadge>
              </div>
            ) : null}
          </div>
        </div>
        <div data-stay-slot="" className={styles.staySlot} />
      </header>
      <main id="main-content" tabIndex={-1} className={styles.main}>
        {children}
      </main>
    </div>
  );
}
