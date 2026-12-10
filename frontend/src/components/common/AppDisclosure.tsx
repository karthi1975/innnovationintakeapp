/**
 * AppDisclosure: progressive disclosure (HCI Simplicity, Structure). A native details/summary, so it is
 * keyboard and screen-reader operable without scripting. The title carries a count so the size of what is
 * inside is known before it is opened; `note` is a short state ("being written", "1 new").
 */
import { makeStyles, tokens } from '@fluentui/react-components';
import { ChevronRight16Regular } from '@fluentui/react-icons';
import type { ReactNode } from 'react';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { border, pad, radius } from './styles.ts';

export interface AppDisclosureProps {
  title: string;
  /** Shown after the title, for example "(4)". */
  count?: number | undefined;
  note?: string | undefined;
  defaultOpen?: boolean | undefined;
  /** Called when the person opens or closes it (for content that is only fetched once wanted). */
  onToggle?: ((open: boolean) => void) | undefined;
  children: ReactNode;
}

const useStyles = makeStyles({
  root: {
    ...border(brand.saltFlat),
    ...radius(tokens.borderRadiusMedium),
    backgroundColor: brand.white,
  },
  summary: {
    ...textStyle.body,
    display: 'flex',
    alignItems: 'center',
    columnGap: density.gap.inline,
    cursor: 'pointer',
    fontWeight: tokens.fontWeightSemibold,
    minHeight: density.size.control,
    ...pad(density.gap.tight, density.pad.cardH),
    listStyleType: 'none',
    '::-webkit-details-marker': { display: 'none' },
    ':focus-visible': { outlineWidth: tokens.strokeWidthThicker, outlineStyle: 'solid', outlineColor: brand.red, outlineOffset: `calc(-1 * ${tokens.strokeWidthThicker})` },
  },
  chevron: { flexShrink: 0 },
  note: { marginLeft: 'auto', fontWeight: tokens.fontWeightRegular, color: brand.slateGray, ...textStyle.small },
  body: { display: 'flex', flexDirection: 'column', rowGap: density.gap.inline, ...pad(density.gap.tight, density.pad.cardH), paddingBottom: density.pad.cardV },
});

export function AppDisclosure({ title, count, note, defaultOpen, onToggle, children }: AppDisclosureProps) {
  const styles = useStyles();
  return (
    <details className={styles.root} open={defaultOpen} onToggle={onToggle ? (e) => onToggle(e.currentTarget.open) : undefined}>
      <summary className={styles.summary}>
        <ChevronRight16Regular aria-hidden className={styles.chevron} />
        <span>{count === undefined ? title : `${title} (${count})`}</span>
        {note ? <span className={styles.note}>{note}</span> : null}
      </summary>
      <div className={styles.body}>{children}</div>
    </details>
  );
}
