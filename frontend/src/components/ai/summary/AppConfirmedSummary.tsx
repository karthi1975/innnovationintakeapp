/**
 * AppConfirmedSummary: the committee summary as the intake team reads it on the governance page. Only a confirmed
 * summary is shown, with who confirmed it; a draft never appears here (AI-3). Read only.
 */
import { makeStyles } from '@fluentui/react-components';
import type { ConfirmedSummaryView } from '@intake/shared/api/ai';
import { useCommitteeSummary } from '../../../hooks/queries/useAiStaff.ts';
import { brand } from '../../../theme/colors.ts';
import { density, textStyle } from '../../../theme/density.ts';
import { AppBadge } from '../../common/index.ts';
import { AppPanel } from '../../reviewer/AppPanel.tsx';
import { AppInsights, type AppInsightsProps } from './AppInsights.tsx';
import { readInsights } from './insights.ts';
import { formatWhen } from '../../submission/format.ts';

const useStyles = makeStyles({
  stack: { display: 'flex', flexDirection: 'column', rowGap: density.gap.inline, minWidth: 0 },
  text: { margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
  small: { ...textStyle.small, color: brand.slateGray },
});

export function AppConfirmedSummaryText({ confirmed, signoff, labels }: { confirmed: ConfirmedSummaryView } & Pick<AppInsightsProps, 'signoff' | 'labels'>) {
  const styles = useStyles();
  // A version 2 summary keeps its structure until the lead edits it; an edited one is the lead's own text.
  const insights = confirmed.edited ? undefined : readInsights(confirmed);
  return (
    <div className={styles.stack}>
      <div>
        <AppBadge variant="success">Confirmed</AppBadge>
        {confirmed.outdatedLabel ? <AppBadge variant="warning">{confirmed.outdatedLabel}</AppBadge> : null}
      </div>
      {insights ? <AppInsights insights={insights} {...(signoff ? { signoff } : {})} {...(labels ? { labels } : {})} /> : <p className={styles.text}>{confirmed.text}</p>}
      <span className={styles.small}>{`Confirmed by ${confirmed.confirmedBy}${formatWhen(confirmed.confirmedAt) ? `, ${formatWhen(confirmed.confirmedAt)}` : ''}${confirmed.edited ? `. Edited by ${confirmed.editor ?? 'the analyst'} from the AI draft` : ''}.`}</span>
    </div>
  );
}

export function AppConfirmedSummary({ submissionId, signoff, labels }: { submissionId: string } & Pick<AppInsightsProps, 'signoff' | 'labels'>) {
  const styles = useStyles();
  const summary = useCommitteeSummary(submissionId);
  return (
    <AppPanel title="Summary for the committee">
      {summary.isPending ? <span>Loading the summary…</span> : null}
      {summary.isError ? <span>The summary could not be read right now. Nothing was changed.</span> : null}
      {summary.data?.confirmed ? <AppConfirmedSummaryText confirmed={summary.data.confirmed} {...(signoff ? { signoff } : {})} {...(labels ? { labels } : {})} /> : null}
      {summary.data && !summary.data.confirmed ? <p className={styles.text}>No confirmed summary yet. A draft is not shown here.</p> : null}
    </AppPanel>
  );
}
