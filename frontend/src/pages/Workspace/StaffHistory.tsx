/**
 * StaffHistory: who did what, and when, for the corner of the coordinator's page (ARCH-all-screens screen 2). The staff read of
 * `GET /api/submissions/{id}/history` (oldest first, 20 to a page). It is drawn only when the corner is open, so it asks for nothing before.
 */
import { Spinner, makeStyles, tokens } from '@fluentui/react-components';
import { AppButton, AppMessageBar, AppPagination } from '../../components/common/index.ts';
import { AppDetailsSection } from '../../components/request/index.ts';
import { formatWhen } from '../../components/submission/index.ts';
import { HISTORY_PAGE_SIZE, useSubmissionHistory } from '../../hooks/queries/useSubmissions.ts';
import { useCursorPages } from '../../hooks/useCursorPages.ts';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';

const useStyles = makeStyles({
  list: { margin: 0, paddingLeft: 0, listStyleType: 'none', display: 'flex', flexDirection: 'column', rowGap: density.gap.inline },
  row: { display: 'flex', flexDirection: 'column', rowGap: tokens.spacingVerticalXXS },
  small: { ...textStyle.small, color: brand.slateGray },
  value: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
});

/** The action in words: "submit" and "transition" are the server's names, not what a person would say. */
const words = (action: string, toStage?: string): string => (toStage ? `Moved to ${toStage}` : action.replace(/[._]/g, ' ').replace(/^./, (c) => c.toUpperCase()));

export function StaffHistory({ id }: { id: string }) {
  const styles = useStyles();
  const pages = useCursorPages();
  const history = useSubmissionHistory(id, pages.cursor, true);
  let body;
  if (history.isPending) body = <Spinner size="tiny" label="Loading the history…" labelPosition="after" />;
  else if (history.isError)
    body = (
      <div role="alert">
        <AppMessageBar intent="error" title="We could not load the history.">
          <AppButton variant="secondary" onClick={() => void history.refetch()}>
            Try again
          </AppButton>
        </AppMessageBar>
      </div>
    );
  else if (history.data.audience !== 'staff' || history.data.items.length === 0) body = <p>Nothing has happened yet.</p>;
  else {
    const data = history.data;
    body = (
      <>
        <ol className={styles.list}>
          {data.items.map((h) => (
            <li key={h.id} className={styles.row}>
              <span>{words(h.action, h.toStage)}</span>
              <span className={styles.small}>{`${formatWhen(h.at)} · ${h.actor.name}`}</span>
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
  return <AppDetailsSection title="History">{body}</AppDetailsSection>;
}
