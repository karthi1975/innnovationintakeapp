import { Spinner, Text, makeStyles, tokens } from '@fluentui/react-components';
import type { SubmissionListItem } from '@intake/shared/api/submissions';
import { AppBadge, AppButton, AppLink, AppMessageBar, AppPagination } from '../../components/common/index.ts';
import type { AppBadgeVariant, AppPaginationProps } from '../../components/common/index.ts';
import { border, pad, radius } from '../../components/common/styles.ts';
import { formatWhen } from '../../components/submission/index.ts';
import { namedHolder } from '../../components/submission/holder.ts';
import { brand } from '../../theme/colors.ts';
import { border as edge } from '../../theme/semantic.ts';
import { density, textStyle } from '../../theme/density.ts';

export type YourRequestsState = { kind: 'loading' } | { kind: 'error'; message: string; onRetry: () => void } | { kind: 'ready'; items: readonly SubmissionListItem[] };

/** The paging of the list, supplied by the page that owns the cursor stack. */
export type YourRequestsPaging = Omit<AppPaginationProps, 'label' | 'noun' | 'count'>;

const useStyles = makeStyles({
  region: { display: 'flex', flexDirection: 'column', rowGap: density.gap.inline },
  heading: { ...textStyle.heading },
  empty: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.tight,
    ...border(edge.quiet),
    ...radius(tokens.borderRadiusLarge),
    ...pad(density.pad.cardV, density.pad.cardH),
    backgroundColor: brand.white,
    ...textStyle.body,
  },
  emptyTitle: { fontWeight: tokens.fontWeightSemibold },
  muted: { color: brand.slateGray },
  list: { listStyleType: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', rowGap: density.gap.tight },
  // One line per request, about 44 px: title, then who has it and when it changed, then the status in words.
  item: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: density.gap.section,
    rowGap: density.gap.tight,
    minHeight: density.size.row,
    boxSizing: 'border-box',
    ...border(brand.saltFlat),
    ...radius(tokens.borderRadiusMedium),
    ...pad(density.gap.tight, density.pad.rowH),
    backgroundColor: brand.white,
    ...textStyle.body,
  },
  title: { flexGrow: 1, flexBasis: 0, minWidth: density.width.term, fontWeight: tokens.fontWeightSemibold },
  meta: { ...textStyle.small, color: brand.slateGray },
});

function variantOf(stageId: string): AppBadgeVariant {
  if (stageId === 'draft') return 'neutral';
  if (stageId === 'moreInfo') return 'warning';
  if (stageId === 'decided') return 'success';
  if (stageId === 'disqualified' || stageId === 'withdrawn') return 'danger';
  return 'info';
}

/** The "Your requests" region: always present, with a loading, error, empty and list state, each in words. */
export function YourRequests({ state, paging }: { state: YourRequestsState; paging?: YourRequestsPaging }) {
  const styles = useStyles();
  return (
    <section aria-labelledby="your-requests-heading" className={styles.region}>
      <Text as="h2" id="your-requests-heading" className={styles.heading}>
        Your requests
      </Text>
      {state.kind === 'loading' ? <Spinner size="tiny" label="Loading your requests…" labelPosition="after" /> : null}
      {state.kind === 'error' ? (
        <div role="alert">
          <AppMessageBar intent="error" title="We could not load your requests.">
            {state.message}{' '}
            <AppButton variant="secondary" onClick={state.onRetry}>
              Try again
            </AppButton>
          </AppMessageBar>
        </div>
      ) : null}
      {state.kind === 'ready' && state.items.length === 0 ? (
        <div className={styles.empty}>
          <Text className={styles.emptyTitle}>You have not sent in any requests yet.</Text>
          <Text className={styles.muted}>When you start one, it appears here with where it is up to.</Text>
        </div>
      ) : null}
      {state.kind === 'ready' && state.items.length > 0 ? (
        <>
          <ul className={styles.list}>
            {state.items.map((r) => (
              <li key={r.id} className={styles.item}>
                <span className={styles.title}>
                  <AppLink to={`/submissions/${r.id}`}>{r.title || 'Untitled idea'}</AppLink>
                </span>
                <span className={styles.meta}>
                  {[r.reference ?? 'Not sent yet', r.stage.id === 'draft' || r.stage.id === 'decided' ? undefined : namedHolder(r.assigneeName), `Changed ${formatWhen(r.updatedAt)}`]
                    .filter((x) => x !== undefined)
                    .join(' · ')}
                </span>
                <AppBadge variant={variantOf(r.stage.id)}>{r.stage.label}</AppBadge>
              </li>
            ))}
          </ul>
          {paging ? <AppPagination label="Your requests pages" noun="requests" count={state.items.length} {...paging} /> : null}
        </>
      ) : null}
    </section>
  );
}
