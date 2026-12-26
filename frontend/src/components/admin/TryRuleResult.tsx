/**
 * TryRuleResult: what a routing trial found, in words: how many sent requests would change, what it does to this domain, then each
 * domain that joins or leaves with the requests, each title opening the answers that decided. Nothing here says a real request will change.
 */
import { Text, makeStyles, tokens } from '@fluentui/react-components';
import type { RoutingTrialChange, RoutingTrialResponse } from '@intake/shared/api/admin';
import type { Definition } from '@intake/shared/definitions/types';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppDisclosure } from '../common/index.ts';

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field },
  count: { ...textStyle.heading, margin: 0 },
  line: { ...textStyle.body, margin: 0 },
  note: { ...textStyle.small, color: brand.slateGray, margin: 0 },
  group: { display: 'flex', flexDirection: 'column', rowGap: density.gap.inline },
  heading: { ...textStyle.heading, margin: 0 },
  list: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight },
  answer: { fontWeight: tokens.fontWeightSemibold },
});

const plural = (n: number, one: string, many: string): string => (n === 1 ? one : many);

/** The line that says how many sent requests would change. */
export const headlineOf = (r: RoutingTrialResponse): string =>
  r.changed.length > 0 ? `${r.changed.length} of ${r.tried} past requests would change` : `None of the ${r.tried} past requests would change.`;

interface Group {
  key: string;
  domain: string;
  way: 'added' | 'left out';
  items: RoutingTrialChange[];
}

/** The groups, the domain being edited first, each in the order it first appears. */
function groupsOf(changed: readonly RoutingTrialChange[], domain: string): Group[] {
  const groups = new Map<string, Group>();
  for (const c of changed) {
    for (const [way, list] of [
      ['added', c.added],
      ['left out', c.removed],
    ] as const) {
      for (const d of list) {
        const g = groups.get(`${way}:${d}`) ?? { key: `${way}:${d}`, domain: d, way, items: [] };
        g.items.push(c);
        groups.set(g.key, g);
      }
    }
  }
  return [...groups.values()].sort((a, b) => Number(b.domain === domain) - Number(a.domain === domain));
}

export interface TryRuleResultProps {
  result: RoutingTrialResponse;
  domain: string;
  definition: Definition;
}

export function TryRuleResult({ result, domain, definition }: TryRuleResultProps) {
  const styles = useStyles();
  const labelOf = (id: string): string => definition.domains.find((d) => d.id === id)?.label ?? id;
  const questionOf = (id: string): string => definition.questions.find((q) => q.id === id)?.label ?? 'A question that is no longer asked';
  const mine = result.perDomain.find((p) => p.domain === domain);

  if (result.tried === 0) return <p className={styles.line}>There are no sent requests to try it on.</p>;
  return (
    <div className={styles.root}>
      <div>
        <p className={styles.count}>{headlineOf(result)}</p>
        {mine && mine.before !== mine.after ? <p className={styles.line}>{`${labelOf(domain)} would review ${mine.after}, not ${mine.before}.`}</p> : null}
      </div>
      {groupsOf(result.changed, domain).map((g) => (
        <section key={g.key} className={styles.group}>
          <Text as="h3" className={styles.heading}>{`${labelOf(g.domain)} ${g.way} (${g.items.length})`}</Text>
          <div className={styles.list}>
            {g.items.map((c) => {
              const why = c.because.filter((b) => b.domain === g.domain);
              return (
                <AppDisclosure key={c.id} title={c.title}>
                  {c.reference ? <p className={styles.note}>{c.reference}</p> : null}
                  {why.length > 0 ? (
                    why.map((b) => (
                      <p key={b.questionId} className={styles.line}>
                        {`${questionOf(b.questionId)}: `}
                        <span className={styles.answer}>{b.answer}</span>
                      </p>
                    ))
                  ) : (
                    <p className={styles.line}>No one answer decided this. It depends on a count or a number.</p>
                  )}
                </AppDisclosure>
              );
            })}
          </div>
        </section>
      ))}
      {result.undecided > 0 ? (
        <p className={styles.line}>{`${result.undecided} could not be tried. ${plural(result.undecided, 'It', 'They')} did not have an answer the rule reads.`}</p>
      ) : null}
      {result.truncated ? <p className={styles.note}>Only the newest 500 sent requests were tried.</p> : null}
    </div>
  );
}
