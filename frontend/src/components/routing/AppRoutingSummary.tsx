/**
 * AppRoutingSummary: the routing block of the check page, before Send (ARCH-intelligent-routing 6.1). It says which
 * IT domains will review the request, grouped by how sure the requester was: Needed (a firm answer), To check
 * (only Unsure answers; the team will confirm), Also needed (Project Management, by the count of other domains).
 * Each routed domain shows the question and the answer that caused it, with a Change link that returns to this page.
 * Domains that are not needed are one click away, with the reason.
 * HCI: Gulf of evaluation closed before an action that cannot be undone, Recognition (the question is shown again
 * with its answer), Feedback, Tolerance (a slip becomes visible and Change fixes it), no meaning by colour alone
 * (every group has a text heading), Feedforward (the tip on Unsure).
 */
import { makeStyles, tokens } from '@fluentui/react-components';
import { useId } from 'react';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppButton, AppDisclosure } from '../common/index.ts';
import { AppWhereItGoes } from './AppWhereItGoes.tsx';
import { useCheckChanges } from './checkChangesContext.ts';
import type { RoutedDomainLine, RoutingSummaryData } from './summarizeRouting.ts';

export interface AppRoutingSummaryProps {
  summary: RoutingSummaryData;
  /** Goes to the question and returns to the check page. */
  onChange: (questionId: string) => void;
}

const useStyles = makeStyles({
  root: { ...textStyle.body, display: 'flex', flexDirection: 'column', rowGap: density.gap.field },
  heading: { ...textStyle.heading, margin: 0 },
  lead: { margin: 0 },
  group: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight },
  groupHeading: { ...textStyle.labelDense, margin: 0 },
  groupNote: { ...textStyle.small, color: brand.slateGray, fontWeight: tokens.fontWeightRegular },
  list: { listStyleType: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', rowGap: density.gap.field },
  domain: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight },
  name: { fontWeight: tokens.fontWeightSemibold },
  evidence: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline },
  muted: { ...textStyle.small, color: brand.slateGray, margin: 0 },
});

const count = (n: number): string => `${n} IT ${n === 1 ? 'domain' : 'domains'}`;

/** Where the page lets answers be changed in place (`CheckChangesProvider`) this is "Where it goes"; elsewhere the block as it was. */
export function AppRoutingSummary(props: AppRoutingSummaryProps) {
  return useCheckChanges() ? <AppWhereItGoes /> : <RoutingBlocks {...props} />;
}

function RoutingBlocks({ summary, onChange }: AppRoutingSummaryProps) {
  const styles = useStyles();
  const uid = useId();
  const { needed, toCheck, alsoNeeded, notNeeded, waiting, routedCount } = summary;

  const routed = (title: string, note: string, lines: readonly RoutedDomainLine[], key: string) =>
    lines.length === 0 ? null : (
      <section aria-labelledby={`${uid}-${key}`} className={styles.group}>
        <h3 id={`${uid}-${key}`} className={styles.groupHeading}>
          {title} <span className={styles.groupNote}>{note}</span>
        </h3>
        <ul className={styles.list}>
          {lines.map((line) => (
            <li key={line.domain} className={styles.domain}>
              <span className={styles.name}>{line.label}</span>
              {line.evidence.length > 0 ? (
                line.evidence.map((e) => (
                  <div key={e.questionId} className={styles.evidence}>
                    <span>{`“${e.question}” ${e.answer}`}</span>
                    <AppButton variant="ghost" aria-label={`Change your answer to: ${e.question}`} onClick={() => onChange(e.questionId)}>
                      Change
                    </AppButton>
                  </div>
                ))
              ) : (
                <span>{line.reason}</span>
              )}
            </li>
          ))}
        </ul>
      </section>
    );

  return (
    <section aria-labelledby={`${uid}-title`} className={styles.root}>
      <h2 id={`${uid}-title`} className={styles.heading}>
        Where your request will go
      </h2>
      {summary.determined ? (
        routedCount > 0 ? (
          <p
            className={styles.lead}
          >{`Based on your answers, this request needs review by ${count(routedCount)}.${routedCount > 1 ? ' Each one works on its part at the same time.' : ''}`}</p>
        ) : (
          <p className={styles.lead}>
            Based on your answers, no additional IT domain review is needed. Your request goes to the intake coordinator, who will tell you how it will be handled.
          </p>
        )
      ) : (
        <p className={styles.lead}>Answer the questions that are still missing to see where your request will go.</p>
      )}
      {routed('Needed', 'Your answers show this team is needed', needed, 'needed')}
      {routed('To check', 'You answered Unsure, so the team will confirm', toCheck, 'check')}
      {routed('Also needed', '', alsoNeeded, 'also')}
      {waiting.length > 0 ? (
        <p className={styles.muted}>
          {`We cannot show ${count(waiting.length)} yet. Answer the questions listed above and ${waiting.length === 1 ? 'it' : 'they'} will appear here.`}
        </p>
      ) : null}
      {notNeeded.length > 0 ? (
        <AppDisclosure title="Not needed" count={notNeeded.length} note={notNeeded.map((n) => n.label).join(', ')}>
          <ul className={styles.list}>
            {notNeeded.map((n) => (
              <li key={n.domain} className={styles.domain}>
                <span className={styles.name}>{n.label}</span>
                <span>{n.reason}</span>
              </li>
            ))}
          </ul>
        </AppDisclosure>
      ) : null}
      <p className={styles.muted}>If you know an answer, choosing Yes or No sends your request to fewer people, so it moves faster.</p>
    </section>
  );
}
