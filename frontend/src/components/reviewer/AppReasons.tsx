/** Why something is unavailable, in words: a short list, or a count that opens the whole list when there are many. */
import { makeStyles } from '@fluentui/react-components';
import { useId } from 'react';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';

const useStyles = makeStyles({
  root: { ...textStyle.small, color: brand.slateGray, display: 'block' },
  list: { margin: 0, paddingLeft: density.gap.page },
  summary: { cursor: 'pointer' },
});

export interface AppReasonsProps {
  reasons: readonly string[];
  /** More than this many reasons are folded behind a count. */
  fold?: number;
  /** Words before the list, for example "Unavailable:". */
  lead?: string;
  id?: string;
}

export function AppReasons({ reasons, fold = 2, lead = 'Unavailable:', id }: AppReasonsProps) {
  const styles = useStyles();
  const uid = useId();
  if (reasons.length === 0) return null;
  const list = (
    <ul className={styles.list}>
      {reasons.map((r) => (
        <li key={r}>{r}</li>
      ))}
    </ul>
  );
  return (
    <span id={id ?? uid} className={styles.root}>
      {reasons.length > fold ? (
        <details>
          <summary className={styles.summary}>{`${lead} ${reasons.length} things to finish first`}</summary>
          {list}
        </details>
      ) : (
        <>
          {lead}
          {list}
        </>
      )}
    </span>
  );
}
