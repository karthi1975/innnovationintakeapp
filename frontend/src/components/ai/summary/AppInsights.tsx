/**
 * AppInsights: the combined insights for governance, as the lead reads them (S-A5). Three parts, in the order the committee needs
 * them: "Where the domains differ" (what must be resolved), the points grouped by domain with that domain's sign-off state beside
 * the heading, and one line "Nothing yet from: ...". Every statement shows its quote and whose words it is, without opening
 * anything. There is no decision, recommendation or score here: the code does not produce one and this screen does not invent one.
 */
import { quoteLead } from '../quoteLead.ts';
import { makeStyles } from '@fluentui/react-components';
import type { CommitteeInsightsPayload, InsightQuote } from '@intake/shared/ports/insights';
import { brand } from '../../../theme/colors.ts';
import { density, textStyle } from '../../../theme/density.ts';
import { AppBadge, type AppBadgeVariant } from '../../common/index.ts';
import { domainName, groupPoints, hasNothingToConfirm, whoSaid } from './insights.ts';

const useStyles = makeStyles({
  stack: { display: 'flex', flexDirection: 'column', rowGap: density.gap.inline, minWidth: 0 },
  heading: { ...textStyle.heading, margin: 0 },
  subheading: { ...textStyle.body, fontWeight: 600, margin: 0 },
  headingLine: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline },
  list: { margin: 0, paddingLeft: density.gap.page, display: 'flex', flexDirection: 'column', rowGap: density.gap.inline },
  text: { margin: 0, overflowWrap: 'anywhere' },
  quote: { display: 'block', ...textStyle.small, color: brand.slateGray, overflowWrap: 'anywhere' },
});

/** The sign-off state of a domain in words, as the page shows it beside the domain's heading. */
export interface SignOffState {
  label: string;
  variant: AppBadgeVariant;
}

export interface AppInsightsProps {
  insights: CommitteeInsightsPayload;
  /** Each domain's sign-off state by domain id, when the page knows it (the governance page does). */
  signoff?: Readonly<Record<string, SignOffState>>;
  /** Domain labels by id, beyond the ones the insights carry. */
  labels?: Readonly<Record<string, string>>;
}

export function AppInsights({ insights, signoff = {}, labels = {} }: AppInsightsProps) {
  const styles = useStyles();
  const names: Record<string, string> = { ...labels, ...Object.fromEntries(insights.nothingYet.map((n) => [n.domain, n.label])) };
  const groups = groupPoints(insights.points, names);
  const quote = (q: InsightQuote, key: string) => (
    <span key={key} className={styles.quote}>
      {`${quoteLead(whoSaid(q.section, names), q.quoteLabel)}“${q.quote}”`}
    </span>
  );
  return (
    <div className={styles.stack}>
      {hasNothingToConfirm(insights) ? (
        <p className={styles.text}>{insights.nothingYet.length > 0 ? 'No points yet: no domain has written anything the AI could use.' : 'The AI kept nothing from this request. It could not back any point with words from it.'}</p>
      ) : null}

      {insights.differences.length > 0 ? (
        <div className={styles.stack}>
          <h3 className={styles.heading}>Where the domains differ</h3>
          <ul className={styles.list}>
            {insights.differences.map((d, i) => (
              <li key={`${d.text}-${i}`}>
                <p className={styles.text}>{d.text}</p>
                {quote(d.first, 'a')}
                {quote(d.second, 'b')}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {groups.length > 0 ? (
        <div className={styles.stack}>
          <h3 className={styles.heading}>Points by domain</h3>
          {groups.map((g) => {
            const state = signoff[g.key];
            return (
              <div key={g.key} className={styles.stack}>
                <div className={styles.headingLine}>
                  <h4 className={styles.subheading}>{g.heading}</h4>
                  {state ? <AppBadge variant={state.variant}>{state.label}</AppBadge> : null}
                </div>
                <ul className={styles.list}>
                  {g.points.map((p, i) => (
                    <li key={`${p.text}-${i}`}>
                      <p className={styles.text}>{p.text}</p>
                      {quote(p, 'q')}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      ) : null}

      {insights.nothingYet.length > 0 ? <p className={styles.text}>{`Nothing yet from: ${insights.nothingYet.map((n) => domainName(n.domain, names)).join(', ')}.`}</p> : null}
    </div>
  );
}
