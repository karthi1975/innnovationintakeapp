/**
 * HistoryList: a request's history, 20 events to a page, oldest first (D-52). It is only fetched once the
 * person opens "History". The page owns nothing here: the cursor stack is `useCursorPages`, the data is
 * `GET /api/submissions/{id}/history?limit&cursor` through the query hook.
 */
import { Spinner, Text, makeStyles, tokens } from '@fluentui/react-components';
import { AppButton, AppMessageBar, AppPagination } from '../../components/common/index.ts';
import { historyLabel } from '../../components/doors/doorWords.ts';
import { formatWhen } from '../../components/submission/index.ts';
import { HISTORY_PAGE_SIZE, useSubmissionHistory } from '../../hooks/queries/useSubmissions.ts';
import { useCursorPages } from '../../hooks/useCursorPages.ts';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';

const useStyles = makeStyles({
  list: { margin: 0, paddingLeft: 0, listStyleType: 'none', display: 'flex', flexDirection: 'column', rowGap: density.gap.inline },
  row: { display: 'flex', flexDirection: 'column', rowGap: tokens.spacingVerticalXXS },
  label: { fontWeight: tokens.fontWeightSemibold },
  small: { ...textStyle.small, color: brand.slateGray },
  value: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
});

export function HistoryList({ id }: { id: string }) {
  const styles = useStyles();
  const pages = useCursorPages();
  const history = useSubmissionHistory(id, pages.cursor, true);
  if (history.isPending) return <Spinner size="tiny" label="Loading the history…" labelPosition="after" />;
  if (history.isError) {
    return (
      <div role="alert">
        <AppMessageBar intent="error" title="We could not load the history.">
          <AppButton variant="secondary" onClick={() => void history.refetch()}>
            Try again
          </AppButton>
        </AppMessageBar>
      </div>
    );
  }
  const data = history.data;
  if (data.audience !== 'submitter') return <Text>The history is shown to staff on their own page.</Text>;
  if (data.items.length === 0) return <Text>Nothing has happened yet.</Text>;
  return (
    <>
      <ol className={styles.list}>
        {data.items.map((h) => (
          <li key={h.id} className={styles.row}>
            <span className={styles.label}>{historyLabel(h.action, h.label)}</span>
            <span className={styles.small}>{`${formatWhen(h.at)} · ${h.actor}`}</span>
            {h.reason ? <span className={styles.value}>{`“${h.reason}”`}</span> : null}
          </li>
        ))}
      </ol>
      <AppPagination
        label="History pages"
        noun="events"
        pageIndex={pages.pageIndex}
        pageSize={HISTORY_PAGE_SIZE}
        count={data.items.length}
        total={data.total}
        hasNext={data.cursor !== undefined}
        loading={history.isFetching && history.isPlaceholderData}
        onPrevious={pages.previous}
        onNext={() => pages.next(data.cursor)}
      />
    </>
  );
}
