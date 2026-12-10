/**
 * AppModeOption: one of the two ways to begin a request (D-51). A titled surface with a real heading,
 * its explanation and one action. It is a plain `section`, not a Fluent Card, so Tab order is the
 * document order (a Card installs Tabster, which also stalls Tab in jsdom and so cannot be walked in a test).
 */
import { Text, makeStyles, tokens } from '@fluentui/react-components';
import type { ReactNode } from 'react';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { border, pad, radius } from '../common/styles.ts';

export interface AppModeOptionProps {
  title: string;
  children: ReactNode;
}

const useStyles = makeStyles({
  box: {
    ...textStyle.body,
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.field,
    ...border(brand.saltFlat),
    ...radius(tokens.borderRadiusLarge),
    ...pad(density.pad.cardV, density.pad.cardH),
    backgroundColor: brand.white,
  },
  title: { ...textStyle.heading },
});

export function AppModeOption({ title, children }: AppModeOptionProps) {
  const styles = useStyles();
  return (
    <section className={styles.box} aria-label={title}>
      <Text as="h2" className={styles.title}>
        {title}
      </Text>
      {children}
    </section>
  );
}
