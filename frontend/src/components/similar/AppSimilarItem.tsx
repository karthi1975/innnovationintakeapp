/**
 * AppSimilarItem: one past request in a "Similar requests" list. Reference, title, stage and outcome in words; why it
 * matched; for a domain, that domain's sign-off and comment; "Open" (a new tab) and "Not similar". There is no Copy
 * and no Merge: a person reads the past request and decides (over-automation takes control away, R2.1).
 */
import { Text, makeStyles } from '@fluentui/react-components';
import type { SimilarItem } from '@intake/shared/api/retrieval';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppButton, AppLink } from '../common/index.ts';
import { AppMatchReason } from './AppMatchReason.tsx';

/** A sign-off status in words, as the review page says it. */
const SIGN_OFF_WORD = { awaiting: 'waiting for review', signedOff: 'signed off', needsReReview: 'needs another look' } as const;

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight, minWidth: 0 },
  head: { display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', columnGap: density.gap.inline, rowGap: density.gap.tight },
  title: { fontWeight: 600, overflowWrap: 'anywhere' },
  state: { ...textStyle.small, color: brand.slateGray },
  signOff: { margin: 0, overflowWrap: 'anywhere' },
  actions: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline, rowGap: density.gap.tight },
});

/** "REF · Title", or just the title for a request with no reference (withdrawn before it was sent). */
export const titleLine = (r: { reference: string; title: string }): string => (r.reference.trim() === '' ? r.title : `${r.reference} · ${r.title}`);
/** "REF Title" for names read aloud, without a stray leading space. */
export const nameOf = (r: { reference: string; title: string }): string => `${r.reference} ${r.title}`.trim();

export interface AppSimilarItemProps {
  item: SimilarItem;
  /** Where "Open" goes. */
  openTo: string;
  /** Set for a domain list: the sign-off is that domain's, so it is named. */
  domainLabel?: string | undefined;
  busy?: boolean;
  onNotSimilar: () => void;
  /** Opt in: the list around says how it matched once, so a match on words does not say it again. */
  compact?: boolean | undefined;
}

export function AppSimilarItem({ item, openTo, domainLabel, busy, onNotSimilar, compact }: AppSimilarItemProps) {
  const styles = useStyles();
  const name = nameOf(item);
  const sign = item.domainSignOff;
  return (
    <div className={styles.root}>
      <div className={styles.head}>
        <Text className={styles.title}>{titleLine(item)}</Text>
        <span className={styles.state}>{item.outcome ? `${item.stageLabel}: ${item.outcome}` : item.stageLabel}</span>
      </div>
      <AppMatchReason matchedBy={item.matchedBy} explanation={item.explanation} omitBy={compact === true && item.matchedBy === 'words'} />
      {sign ? (
        <p className={styles.signOff}>
          {`${domainLabel ?? sign.domain}: ${SIGN_OFF_WORD[sign.status]}`}
          {sign.comment ? `, “${sign.comment}”` : ''}
        </p>
      ) : null}
      <div className={styles.actions}>
        <AppLink to={openTo} target="_blank" rel="noopener noreferrer" aria-label={`Open, ${name} (opens in a new tab)`}>
          Open
        </AppLink>
        <AppButton variant="ghost" aria-label={`Not similar: ${name}`} disabledFocusable={busy === true} onClick={busy ? undefined : onNotSimilar}>
          Not similar
        </AppButton>
      </div>
    </div>
  );
}
