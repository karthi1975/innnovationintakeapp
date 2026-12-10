/**
 * AppStatusBlock: "Where it is / Who has it now / What is next" (DESIGN-intake-ux 6.4). The first thing on
 * the request page and on the confirmation, so the answer to "where is it and is anything needed from me?"
 * is never behind a click (Gulf of evaluation, Perceptibility).
 */
import { makeStyles, tokens } from '@fluentui/react-components';
import type { ReactNode } from 'react';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { border, pad, radius } from '../common/styles.ts';

export interface StatusRow {
  term: string;
  detail: ReactNode;
}

const useStyles = makeStyles({
  box: { ...textStyle.body, ...border(brand.saltFlat), ...radius(tokens.borderRadiusLarge), ...pad(density.pad.cardV, density.pad.cardH), backgroundColor: brand.white, margin: 0 },
  row: { display: 'grid', gridTemplateColumns: `minmax(${density.width.term}, 1fr) minmax(0, 4fr)`, columnGap: density.gap.section, ...pad(density.gap.tight, '0') },
  term: { fontWeight: tokens.fontWeightSemibold, color: brand.slateGray },
  detail: { margin: 0, overflowWrap: 'anywhere' },
});

export function AppStatusBlock({ rows, label }: { rows: readonly StatusRow[]; label: string }) {
  const styles = useStyles();
  return (
    <dl className={styles.box} aria-label={label}>
      {rows.map((r) => (
        <div key={r.term} className={styles.row}>
          <dt className={styles.term}>{r.term}</dt>
          <dd className={styles.detail}>{r.detail}</dd>
        </div>
      ))}
    </dl>
  );
}
