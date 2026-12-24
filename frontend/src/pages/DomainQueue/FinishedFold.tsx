/**
 * The fold of the finished requests (moment 7 of docs/design/MOTION-and-titles.md): a line with an arrow, and what is inside opens in place
 * (160 ms) and closes (120 ms), on `AppFold`. The arrow is a different picture when open, not a turning one, so no animation is left
 * running. What is inside is made only once the person opens it (the caller reads it then).
 */
import { makeStyles, tokens } from '@fluentui/react-components';
import { ChevronDown16Regular, ChevronRight16Regular } from '@fluentui/react-icons';
import { useId, type ReactNode } from 'react';
import { border, pad, radius } from '../../components/common/styles.ts';
import { AppFold } from '../../components/motion/index.ts';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';

const useStyles = makeStyles({
  root: { ...border(brand.saltFlat), ...radius(tokens.borderRadiusMedium), backgroundColor: brand.white },
  summary: {
    ...textStyle.body,
    display: 'flex',
    alignItems: 'center',
    columnGap: density.gap.inline,
    width: '100%',
    cursor: 'pointer',
    font: 'inherit',
    fontWeight: tokens.fontWeightSemibold,
    color: 'inherit',
    backgroundColor: 'transparent',
    minHeight: density.size.control,
    textAlign: 'left',
    ...border('transparent', '0'),
    ...pad(density.gap.tight, density.pad.cardH),
    ':focus-visible': { outlineWidth: tokens.strokeWidthThicker, outlineStyle: 'solid', outlineColor: brand.red, outlineOffset: `calc(-1 * ${tokens.strokeWidthThicker})` },
  },
  body: { display: 'flex', flexDirection: 'column', rowGap: density.gap.inline, ...pad(density.gap.tight, density.pad.cardH), paddingBottom: density.pad.cardV },
  arrow: { flexShrink: 0 },
});

export interface FinishedFoldProps {
  title: string;
  count?: number | undefined;
  open: boolean;
  onToggle: (open: boolean) => void;
  children: ReactNode;
}

export function FinishedFold({ title, count, open, onToggle, children }: FinishedFoldProps) {
  const styles = useStyles();
  const id = useId();
  const Arrow = open ? ChevronDown16Regular : ChevronRight16Regular;
  return (
    <div className={styles.root}>
      <button type="button" className={styles.summary} aria-expanded={open} aria-controls={id} onClick={() => onToggle(!open)}>
        <Arrow aria-hidden className={styles.arrow} />
        <span>{count === undefined ? title : `${title} (${count})`}</span>
      </button>
      <AppFold open={open} id={id} moment="fold">
        <div className={styles.body}>{children}</div>
      </AppFold>
    </div>
  );
}
