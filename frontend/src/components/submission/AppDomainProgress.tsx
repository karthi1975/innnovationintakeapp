/**
 * AppDomainProgress: the requester's ONE list of IT domains on a sent request (UX-STEP-AUDIT A7). Each routed domain is one row
 * with its status in words, why it was asked, and its sign-off comment; the domains that are not involved fold into a closed
 * disclosure with their reasons (D-24). It reads only what the submitter projection sends: status and reason, never a domain's
 * answers, notes or checks. Status is a word and a badge, never colour alone.
 */
import { Text, makeStyles, tokens } from '@fluentui/react-components';
import { density, textStyle } from '../../theme/density.ts';
import { AppBadge, AppDisclosure } from '../common/index.ts';
import { DOMAIN_PROGRESS_EMPTY, domainProgress, domainProgressHeading, domainsAtWork, type DomainProgressInput } from './domainProgress.ts';

/** The list is built by `domainProgress`, which the PDF export uses too. */
export type AppDomainProgressProps = DomainProgressInput;

const useStyles = makeStyles({
  region: { display: 'flex', flexDirection: 'column', rowGap: density.gap.inline },
  heading: { ...textStyle.heading },
  list: { margin: 0, paddingLeft: 0, listStyleType: 'none', display: 'flex', flexDirection: 'column', rowGap: density.gap.inline, ...textStyle.body },
  row: { display: 'flex', flexDirection: 'column', rowGap: tokens.spacingVerticalXXS },
  head: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline },
  name: { fontWeight: tokens.fontWeightSemibold },
  value: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
  small: { ...textStyle.small, color: tokens.colorNeutralForeground2 },
});

export function AppDomainProgress(props: AppDomainProgressProps) {
  const styles = useStyles();
  const { rows, total, signed, notInvolved } = domainProgress(props);
  const heading = domainProgressHeading(total, signed, domainsAtWork(props.work, props.reviews));
  return (
    <section aria-labelledby="domain-progress-heading" className={styles.region}>
      <Text as="h2" id="domain-progress-heading" className={styles.heading}>
        {heading}
      </Text>
      {rows.length === 0 ? (
        <Text>{DOMAIN_PROGRESS_EMPTY}</Text>
      ) : (
        <ul className={styles.list} aria-labelledby="domain-progress-heading">
          {rows.map((r) => (
            <li key={r.key} className={styles.row}>
              <span className={styles.head}>
                <span className={styles.name}>{r.label}</span>
                <AppBadge variant={r.variant}>{r.status}</AppBadge>
              </span>
              {r.why ? <span className={styles.value}>{`Why: ${r.why}`}</span> : null}
              {r.comment ? <span className={styles.value}>{`“${r.comment}”`}</span> : null}
              {r.withdrawn ? <span className={styles.value}>{`Sign-off withdrawn: ${r.withdrawn}`}</span> : null}
              {r.notes.map((n) => (
                <span key={n} className={styles.small}>
                  {n}
                </span>
              ))}
            </li>
          ))}
        </ul>
      )}
      {notInvolved.length > 0 ? (
        <AppDisclosure title="Not involved" count={notInvolved.length}>
          <ul className={styles.list}>
            {notInvolved.map((r) => (
              <li key={r.domain} className={styles.row}>
                <span className={styles.name}>{r.label}</span>
                <span className={styles.value}>{r.reason}</span>
              </li>
            ))}
          </ul>
        </AppDisclosure>
      ) : null}
    </section>
  );
}
