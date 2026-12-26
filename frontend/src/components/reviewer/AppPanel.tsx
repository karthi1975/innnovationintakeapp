/**
 * AppPanel: a titled section of a staff screen (a thin border, no shadow). It is a plain labelled section, not a
 * Fluent Card, because Card installs Tabster, which stalls Tab in jsdom (the keyboard walks need real Tab).
 * The `prominent` panel is the one that holds the screen's primary action.
 */
import { Text, makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { createContext, useContext, useId, type ReactNode } from 'react';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { border, pad, radius } from '../common/styles.ts';

/**
 * True inside a pane that is itself the white sheet (the request type editor): a panel draws no box of its own there, and its title stays at the
 * top of the pane while the rest scrolls.
 */
export const PanelInSheet = createContext(false);

export interface AppPanelProps {
  title: string;
  headingLevel?: 2 | 3 | 4;
  prominent?: boolean;
  /** Opt in: no border, no padding, no fill, and the aside follows the title instead of sitting at the far right. For the review desk. */
  flat?: boolean;
  /** Shown on the right of the title line (a count, a state word). */
  aside?: ReactNode;
  children: ReactNode;
}

const useStyles = makeStyles({
  root: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.inline,
    minWidth: 0,
    ...border(brand.saltFlat),
    ...radius(tokens.borderRadiusLarge),
    ...pad(density.pad.cardV, density.pad.cardH),
    backgroundColor: brand.white,
    ...textStyle.body,
  },
  prominent: { borderTopWidth: density.size.rule, borderTopColor: brand.red },
  flat: { ...border('transparent', '0'), ...radius('0'), ...pad('0', '0'), backgroundColor: 'transparent' },
  inSheet: { ...border('transparent', '0'), ...radius('0'), paddingTop: '0' },
  headStays: { position: 'sticky', top: 0, zIndex: 1, backgroundColor: brand.white, ...pad(density.pad.cardV, '0'), paddingBottom: density.gap.tight },
  headFlat: { justifyContent: 'flex-start' },
  head: { display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: density.gap.inline },
  title: { ...textStyle.heading },
});

export function AppPanel({ title, headingLevel = 2, prominent, flat, aside, children }: AppPanelProps) {
  const styles = useStyles();
  const id = useId();
  const inSheet = useContext(PanelInSheet);
  return (
    <section aria-labelledby={id} className={mergeClasses(styles.root, prominent && !flat && styles.prominent, flat && styles.flat, inSheet && styles.inSheet)}>
      <div className={mergeClasses(styles.head, flat && styles.headFlat, inSheet && styles.headStays)} {...(inSheet ? { 'data-pane-head': '' } : {})}>
        <Text as={`h${headingLevel}`} id={id} className={styles.title}>
          {title}
        </Text>
        {aside}
      </div>
      {children}
    </section>
  );
}
