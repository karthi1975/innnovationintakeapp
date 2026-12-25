/**
 * One row of a list on Home (the approved mock-up, D-96): the title, one small line under it, the bars of the IT domains, and the action
 * at the right. The title wraps and is never cut. From 720 wide it is three columns; below that everything stands in one column.
 */
import { makeStyles, tokens } from '@fluentui/react-components';
import type { ReactNode } from 'react';
import { brand } from '../../theme/colors.ts';
import { density, media, textStyle } from '../../theme/density.ts';

const useStyles = makeStyles({
  row: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr)',
    gap: `${tokens.spacingVerticalXS} ${density.gap.section}`,
    alignItems: 'center',
    minHeight: '4rem',
    boxSizing: 'border-box',
    paddingTop: tokens.spacingVerticalS,
    paddingBottom: tokens.spacingVerticalS,
    [media.notNarrow]: { gridTemplateColumns: 'minmax(0, 1fr) 9.5rem 10.5rem' },
  },
  text: { minWidth: 0, display: 'flex', flexDirection: 'column', rowGap: '0' },
  title: { ...textStyle.body, margin: 0, overflowWrap: 'anywhere' },
  small: { ...textStyle.small, margin: 0, color: brand.slateGray, overflowWrap: 'anywhere' },
  bars: { [media.notNarrow]: { gridColumn: 2 } },
  action: { justifySelf: 'start', [media.notNarrow]: { gridColumn: 3, justifySelf: 'end' } },
});

export function HomeRow({ title, small, bars, action }: { title: ReactNode; small: ReactNode; bars?: ReactNode; action?: ReactNode }) {
  const styles = useStyles();
  return (
    <li className={styles.row}>
      <div className={styles.text}>
        <p className={styles.title}>{title}</p>
        <p className={styles.small}>{small}</p>
      </div>
      {bars ? <div className={styles.bars}>{bars}</div> : null}
      {action ? <div className={styles.action}>{action}</div> : null}
    </li>
  );
}
