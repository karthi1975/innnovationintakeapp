/**
 * AppDomainStates: the names behind the bars, each state said once ("Waiting, 3 days: Legal, Data"). For staff and for a reviewer; a
 * requester gets the bars only. A name is followed by who has it only when the server gave that (coordinator and admin), and an open
 * flag shows only when the server sent one. Open work comes first, signed off last.
 */
import { makeStyles, tokens } from '@fluentui/react-components';
import { density, textStyle } from '../../theme/density.ts';
import { text } from '../../theme/semantic.ts';
import { AppStateMark } from './AppStateMark.tsx';
import { domainWord, type DomainStateLike, type StateName } from './stateWords.ts';

export interface AppDomainStatesProps {
  domains: readonly DomainStateLike[];
  /** The reader's own domain id: its name gets "(you)". */
  you?: string | undefined;
  /** For tests and screens that fix "today". */
  now?: Date | undefined;
}

const useStyles = makeStyles({
  list: { display: 'grid', rowGap: density.gap.inline, margin: 0, padding: 0 },
  term: { display: 'flex', alignItems: 'center', columnGap: density.gap.inline, ...textStyle.small, color: text.muted, margin: 0 },
  names: { margin: 0, paddingLeft: tokens.spacingHorizontalXXL, color: text.primary, ...textStyle.body },
});

const RANK = (g: { flagged: boolean; state: StateName }): number => (g.flagged ? 0 : { again: 1, waiting: 2, working: 3, signedOff: 4 }[g.state]);

export function AppDomainStates({ domains, you, now = new Date() }: AppDomainStatesProps) {
  const styles = useStyles();
  if (domains.length === 0) return null;
  const groups = new Map<string, { state: StateName; flagged: boolean; names: string[] }>();
  for (const d of domains) {
    const word = domainWord(d, { now });
    const g = groups.get(word) ?? { state: d.state, flagged: d.flagged === true, names: [] };
    g.names.push(`${d.label}${d.domain === you ? ' (you)' : ''}${d.assigneeName ? ` (${d.assigneeName})` : ''}`);
    groups.set(word, g);
  }
  const ordered = [...groups].sort(([, a], [, b]) => RANK(a) - RANK(b));
  return (
    <div role="group" aria-label="IT domains">
      <dl className={styles.list}>
        {ordered.map(([word, g]) => (
          <div key={word}>
            <dt className={styles.term}>
              <AppStateMark state={g.state} flagged={g.flagged} />
              {word}
            </dt>
            <dd className={styles.names}>{g.names.join(', ')}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
