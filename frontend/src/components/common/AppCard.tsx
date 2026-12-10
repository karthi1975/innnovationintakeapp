/** AppCard: a titled surface. The title is a real heading at the level you choose. */
import { Card, Text, makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import type { ReactNode } from 'react';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { border, pad, radius } from './styles.ts';

export interface AppCardProps {
  title: string;
  /** Heading level of the title; pick the one that fits the page outline. */
  headingLevel?: 2 | 3 | 4;
  className?: string;
  /** The one card that is the main thing on the page: a larger title and a red accent rule. */
  prominent?: boolean;
  children: ReactNode;
}

const useStyles = makeStyles({
  // Card padding 12 / 16, a 12 gap inside (D-55). The one main card on a page carries a red rule on top.
  card: {
    ...border(brand.saltFlat),
    ...radius(tokens.borderRadiusLarge),
    ...pad(density.pad.cardV, density.pad.cardH),
    backgroundColor: brand.white,
    boxShadow: 'none',
    rowGap: density.gap.field,
  },
  prominent: { borderTopWidth: density.size.rule, borderTopColor: brand.red },
  title: { ...textStyle.heading },
});

export function AppCard({ title, headingLevel = 2, className, prominent, children }: AppCardProps) {
  const styles = useStyles();
  return (
    <Card className={mergeClasses(styles.card, prominent && styles.prominent, className)} role="group" aria-label={title}>
      <Text as={`h${headingLevel}`} className={styles.title}>
        {title}
      </Text>
      {children}
    </Card>
  );
}
