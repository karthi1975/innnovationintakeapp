/**
 * AppRequestLanes: the picture of one request (ARCH-all-screens screen 5, S21). It is sent, then one track per IT domain, then governance
 * and decided: the request splits and meets again. How far a domain's mark has travelled is its state, and each state is also said in
 * words ("Signed off December 20", "Working on it", "Not started", "Needs another look"), so no one depends on a shape. From 1024 px it is
 * three columns (nine domains fit, one short row each); below that it is one list. The reading order is the picture's order: sent, domains,
 * governance, decided. One row says the domain's name, its mark and its state in words; the reason it was asked and any sign-off comment
 * are behind the name (`renderName`), and a row that has a comment says "Comment" so it is found. The stops say only their name: the line
 * above the picture says who has it and what is decided.
 *
 * It reads only what the requester may read. Never a flag, an unchecked draft, the AI's own sentence, a rule's text or a staff-only
 * answer. A request that was not taken forward, or was withdrawn, ends after its domains.
 * Moment 3 (a domain signs off) is the mark's own; this part adds no movement.
 */
import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import type { ReactNode } from 'react';
import { density, media, textStyle } from '../../theme/density.ts';
import { border, text } from '../../theme/semantic.ts';
import { AppStateMark } from '../progress/AppStateMark.tsx';
import { dateWords, domainWord, type StateName } from '../progress/stateWords.ts';
import type { DomainProgressRow } from './domainProgress.ts';

export interface AppRequestLanesProps {
  rows: readonly DomainProgressRow[];
  stageId: string;
  /** When it was sent (an instant). */
  sentOn?: string | undefined;
  /** Lets a page make a domain's name a button that opens the facts behind it. Default: the name as text. */
  renderName?: ((row: DomainProgressRow) => ReactNode) | undefined;
  /** For tests, and screens that fix "today". */
  now?: Date | undefined;
}

const useStyles = makeStyles({
  root: {
    display: 'grid',
    gridTemplateColumns: '1fr',
    rowGap: density.gap.inline,
    ...textStyle.body,
    color: text.primary,
    [media.wide]: { gridTemplateColumns: '8rem minmax(0, 1fr) 9rem', alignItems: 'stretch' },
  },
  stop: { display: 'flex', flexDirection: 'column', justifyContent: 'center', minWidth: 0 },
  stops: { display: 'flex', flexDirection: 'column', rowGap: density.gap.inline, justifyContent: 'center', [media.wide]: { paddingLeft: tokens.spacingHorizontalXXL } },
  stopName: { display: 'flex', alignItems: 'center', columnGap: density.gap.inline, margin: 0 },
  note: { ...textStyle.small, color: text.muted, margin: 0, paddingLeft: tokens.spacingHorizontalXXL, overflowWrap: 'anywhere' },
  list: {
    listStyleType: 'none',
    margin: 0,
    padding: 0,
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.inline,
    [media.wide]: {
      borderLeft: `${tokens.strokeWidthThin} solid ${border.quiet}`,
      borderRight: `${tokens.strokeWidthThin} solid ${border.quiet}`,
      paddingTop: density.gap.tight,
      paddingBottom: density.gap.tight,
    },
  },
  lane: {
    display: 'grid',
    gridTemplateColumns: '1fr',
    rowGap: tokens.spacingVerticalXXS,
    paddingLeft: density.gap.inline,
    [media.wide]: { gridTemplateColumns: '11rem minmax(0, 1fr)', alignItems: 'center', columnGap: density.gap.inline, paddingLeft: tokens.spacingHorizontalL },
  },
  name: { fontWeight: tokens.fontWeightRegular, overflowWrap: 'anywhere' },
  rail: {
    position: 'relative',
    display: 'flex',
    minWidth: 0,
    minHeight: '1.5rem',
    alignItems: 'center',
    [media.wide]: { '::before': { content: '""', position: 'absolute', left: 0, right: 0, top: '0.75rem', borderTop: `${tokens.strokeWidthThin} solid ${border.quiet}` } },
  },
  at: {
    position: 'relative',
    display: 'inline-flex',
    alignItems: 'center',
    columnGap: density.gap.inline,
    backgroundColor: 'var(--lanes-ground, transparent)',
    paddingRight: tokens.spacingHorizontalS,
    color: text.primary,
  },
  working: { [media.wide]: { marginLeft: '25%' } },
  signedOff: { [media.wide]: { marginLeft: 'auto', paddingRight: 0, paddingLeft: tokens.spacingHorizontalS, flexDirection: 'row-reverse' } },
  tag: { ...textStyle.small, color: text.muted, borderBottom: `${tokens.strokeWidthThin} solid ${border.quiet}` },
  empty: { ...textStyle.small, color: text.muted, margin: 0, paddingLeft: density.gap.inline },
});

type Stop = 'upcoming' | 'current' | 'done';
const ENDED = new Set(['disqualified', 'withdrawn']);

/** "Asked 5 days ago", "Working on it", "Signed off December 24", "Needs another look". A row with no ask date keeps its own words. */
export function laneWords(r: DomainProgressRow, now: Date): string {
  if (r.state === 'waiting' && r.openedAt === undefined) return r.status;
  return domainWord({ domain: r.key, label: r.label, state: r.state, since: r.signedOffAt ?? r.openedAt ?? now.toISOString() }, { now, requester: true });
}

export function AppRequestLanes({ rows, stageId, sentOn, renderName, now = new Date() }: AppRequestLanesProps) {
  const styles = useStyles();
  const ended = ENDED.has(stageId);
  const governance: Stop = stageId === 'decided' ? 'done' : stageId === 'governance' ? 'current' : 'upcoming';
  const decided: Stop = stageId === 'decided' ? 'done' : 'upcoming';
  const markOf = (s: Stop): StateName => (s === 'done' ? 'signedOff' : s === 'current' ? 'working' : 'waiting');
  const sent = sentOn ? dateWords(sentOn, now) : '';
  return (
    <div className={styles.root} role="group" aria-label="Where the request is">
      <div className={styles.stop} data-stop="sent">
        <p className={styles.stopName}>
          <AppStateMark state="signedOff" />
          <span>Sent</span>
        </p>
        {sent ? <p className={styles.note}>{sent}</p> : null}
      </div>
      {rows.length > 0 ? (
        <ul className={styles.list} aria-label="IT domains">
          {rows.map((r) => (
            <li key={r.key} className={styles.lane}>
              <span className={styles.name}>{renderName ? renderName(r) : r.label}</span>
              <span className={styles.rail}>
                <span className={mergeClasses(styles.at, r.state === 'working' && styles.working, r.state === 'signedOff' && styles.signedOff)}>
                  <AppStateMark state={r.state} />
                  <span>{laneWords(r, now)}</span>
                  {r.comment || r.withdrawn ? <span className={styles.tag}>Comment</span> : r.notes.length > 0 ? <span className={styles.tag}>Details</span> : null}
                </span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.empty}>No IT domain is needed.</p>
      )}
      {ended ? null : (
        <div className={styles.stops}>
          <div className={styles.stop} data-stop="governance">
            <p className={styles.stopName}>
              <AppStateMark state={markOf(governance)} />
              <span>Governance</span>
            </p>
          </div>
          <div className={styles.stop} data-stop="decided">
            <p className={styles.stopName}>
              <AppStateMark state={markOf(decided)} />
              <span>Decided</span>
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
