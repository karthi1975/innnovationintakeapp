export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

import { Text, makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import type { ReactNode } from 'react';
import { Link, useInRouterContext } from 'react-router';
import { AppButton } from '../../components/common/index.ts';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { roleLabelOf } from '../types.ts';
import { useOnCount } from './controls/useLocalControls.ts';
import { findPersona, usePersonaStore } from './personaStore.ts';

/**
 * Persistent, undismissable banner, one 24 px line (D-55). Unmistakable by more than colour: the words
 * MOCK MODE and a striped band the real header never uses (design 6.8). It also holds the way to the design
 * gallery, which is not in the main navigation.
 */
const useStyles = makeStyles({
  band: {
    ...textStyle.small,
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: density.gap.section,
    boxSizing: 'border-box',
    minHeight: density.size.banner,
    paddingLeft: density.pad.cardH,
    paddingRight: density.pad.cardH,
    color: brand.bodyText,
    backgroundColor: brand.wasatchSunrise,
    backgroundImage: `repeating-linear-gradient(135deg, rgba(0,0,0,0.10) 0, rgba(0,0,0,0.10) ${tokens.spacingHorizontalM}, transparent ${tokens.spacingHorizontalM}, transparent ${tokens.spacingHorizontalL})`,
    borderBottomWidth: tokens.strokeWidthThin,
    borderBottomStyle: 'solid',
    borderBottomColor: brand.bodyText,
  },
  // A dark chip: the real header is white, so nothing in the product looks like this.
  label: {
    ...textStyle.small,
    fontWeight: tokens.fontWeightBold,
    letterSpacing: '0.08em',
    color: brand.wasatchSunrise,
    backgroundColor: brand.bodyText,
    paddingLeft: density.gap.inline,
    paddingRight: density.gap.inline,
  },
  text: { ...textStyle.small, backgroundColor: brand.wasatchSunrise, paddingLeft: density.gap.tight, paddingRight: density.gap.tight },
  grow: { flexGrow: 1 },
  who: { display: 'flex', alignItems: 'center', columnGap: density.gap.inline },
  link: {
    ...textStyle.small,
    display: 'inline-flex',
    alignItems: 'center',
    minHeight: density.size.target,
    color: brand.bodyText,
    fontWeight: tokens.fontWeightSemibold,
    backgroundColor: brand.wasatchSunrise,
    textDecorationLine: 'underline',
    ':focus-visible': { outlineWidth: tokens.strokeWidthThick, outlineStyle: 'solid', outlineColor: brand.bodyText },
  },
  switch: { ...textStyle.small, minHeight: density.size.target, paddingTop: 0, paddingBottom: 0 },
});

/** The gallery link. The picker screen is drawn outside the router, where only a plain link works. */
function GalleryLink({ className }: { className: string }) {
  const inRouter = useInRouterContext();
  return inRouter ? (
    <Link to="/gallery" className={className}>
      Design gallery
    </Link>
  ) : (
    <a href="/gallery" className={className}>
      Design gallery
    </a>
  );
}

/** The way to the local test controls, with how many switches are on. Plain link outside the router. */
function ControlsLink({ className }: { className: string }) {
  const inRouter = useInRouterContext();
  const count = useOnCount();
  const text = count ? `Test controls (${count} on)` : 'Test controls';
  return inRouter ? (
    <Link to="/local/controls" className={className}>
      {text}
    </Link>
  ) : (
    <a href="/local/controls" className={className}>
      {text}
    </a>
  );
}

export interface MockBannerProps {
  /** The dark chip. Default: the local words. */
  label?: string;
  message?: string;
  /** Name of the region for screen readers. */
  regionLabel?: string;
  /** The design gallery and test controls links (a local run only). */
  showLocalLinks?: boolean;
  /** Extra items at the end of the band (the hosted site puts the signed-in user and Sign out here). */
  extra?: ReactNode;
}

export function MockBanner({
  label = 'MOCK MODE',
  message = 'Simulated sign-in, directory and data. This computer only.',
  regionLabel = 'Mock mode',
  showLocalLinks = true,
  extra,
}: MockBannerProps = {}) {
  const styles = useStyles();
  const personaId = usePersonaStore((s) => s.personaId);
  const clear = usePersonaStore((s) => s.clear);
  const persona = findPersona(personaId);
  return (
    <div className={styles.band} role="region" aria-label={regionLabel}>
      <Text className={styles.label}>{label}</Text>
      <Text className={mergeClasses(styles.text, styles.grow)}>{message}</Text>
      {showLocalLinks ? (
        <>
          <GalleryLink className={styles.link} />
          <ControlsLink className={styles.link} />
        </>
      ) : null}
      {persona ? (
        <div className={styles.who}>
          <Text className={styles.text}>{`Acting as ${persona.displayName} (${roleLabelOf(persona)})`}</Text>
          <AppButton size="small" className={styles.switch} onClick={clear}>
            Switch person
          </AppButton>
        </div>
      ) : null}
      {extra}
    </div>
  );
}
