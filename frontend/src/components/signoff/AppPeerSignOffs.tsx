/**
 * AppPeerSignOffs: where the other IT domains stand, as plain text. Nothing here can be clicked: one domain
 * never signs for another (Affordances). A stale sign-off says so in words.
 */
import { makeStyles } from '@fluentui/react-components';
import type { ReviewPeerView } from '@intake/shared/api/review';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppBadge } from '../common/index.ts';
import { REVIEW_STATUS, whenText } from './signoffWords.ts';

const useStyles = makeStyles({
  list: { margin: 0, padding: 0, listStyleType: 'none', display: 'flex', flexDirection: 'column', rowGap: density.gap.inline, ...textStyle.body },
  row: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight },
  head: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline },
  name: { ...textStyle.labelDense },
  text: { margin: 0, overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' },
  muted: { ...textStyle.small, color: brand.slateGray },
});

export function AppPeerSignOffs({ peers, empty = 'No other IT domain is reviewing this request.' }: { peers: readonly ReviewPeerView[]; empty?: string }) {
  const styles = useStyles();
  if (peers.length === 0) return <span className={styles.muted}>{empty}</span>;
  return (
    <ul className={styles.list}>
      {peers.map((p) => (
        <li key={p.domain} className={styles.row}>
          <span className={styles.head}>
            <span className={styles.name}>{p.label}</span>
            <AppBadge variant={REVIEW_STATUS[p.status].variant}>{REVIEW_STATUS[p.status].word}</AppBadge>
            {p.addedByAi ? <AppBadge variant="info">Added by AI</AppBadge> : null}
          </span>
          {p.reviewer ? <p className={styles.text}>{`${p.reviewer}${whenText(p.signedOffAt) ? `, ${whenText(p.signedOffAt)}` : ''}`}</p> : null}
          {p.comment ? <p className={styles.text}>{`“${p.comment}”`}</p> : null}
        </li>
      ))}
    </ul>
  );
}
