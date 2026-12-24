/**
 * Home: three zones on one screen (D-55): what is waiting for the person, how to start a request, and their
 * requests. Types come from `GET /api/types`, requests from `GET /api/submissions?scope=mine` (page -> hook ->
 * service -> client). "Waiting for you" is worked out from the first requests, so it does not change when
 * "Your requests" is paged. Every list has a loading, error and empty state in words.
 */
import { Spinner, Text, makeStyles } from '@fluentui/react-components';
import { useCurrentUser } from '@platform';
import { useQueries } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { AppButton, AppMessageBar } from '../../components/common/index.ts';
import { AppRequestTypePicker, type RequestTypeOption } from '../../components/layout/index.ts';
import { usePageTitle } from '../../components/layout/usePageTitle.ts';
import { useDraftResumes } from '../../hooks/queries/useDraftResumes.ts';
import { REQUESTS_PAGE_SIZE, useMySubmissionsPage, useWaitingSubmissions } from '../../hooks/queries/useSubmissions.ts';
import { DOMAIN_QUEUE_KEY, DOMAIN_QUEUE_PAGE_SIZE } from '../../hooks/queries/useDomains.ts';
import { useMe } from '../../hooks/queries/useMe.ts';
import { useTypes } from '../../hooks/queries/useTypes.ts';
import { useCursorPages } from '../../hooks/useCursorPages.ts';
import { density, media, textStyle } from '../../theme/density.ts';
import { ReReadNotice } from '../../components/reviewer/rereads.tsx';
import { domainService } from '../../services/domainService.ts';
import { WaitingForYou, type DomainWork } from './WaitingForYou.tsx';
import { YourRequests } from './YourRequests.tsx';

const useStyles = makeStyles({
  page: { display: 'flex', flexDirection: 'column', rowGap: density.gap.section },
  title: { ...textStyle.pageTitle },
  // Waiting for you and the start action share the first row on a wide screen, so both are seen without scrolling.
  top: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr)',
    gap: density.gap.section,
    alignItems: 'start',
    [media.wide]: { gridTemplateColumns: 'minmax(0, 3fr) minmax(0, 2fr)' },
  },
  start: { display: 'flex', flexDirection: 'column', rowGap: density.gap.inline },
  heading: { ...textStyle.heading },
});

const article = (word: string): string => (/^[aeiou]/i.test(word) ? 'an' : 'a');
/** "Start an Innovation request", "Start an IT request": a label that already ends in "request" does not get the word twice. */
const startLabelFor = (label: string): string => `Start ${article(label)} ${label}${/\brequest$/i.test(label.trim()) ? '' : ' request'}`;

/**
 * The waiting count per IT domain the person reviews, over the published request types, from the same queue reads (and
 * cache keys) the Domain queue page uses. Nothing is read for a person with no domain.
 */
function useDomainWork(): DomainWork {
  const me = useMe();
  const types = useTypes();
  const domains = me.data?.domains ?? [];
  const typeIds = (types.data ?? []).filter((t) => t.publishedVersion !== null).map((t) => t.id);
  const pairs = typeIds.flatMap((typeId) => domains.map((domain) => ({ typeId, domain })));
  const results = useQueries({
    queries: pairs.map(({ typeId, domain }) => ({
      queryKey: [...DOMAIN_QUEUE_KEY(typeId, domain), 'awaiting', 'first'] as const,
      queryFn: () => domainService.queue(typeId, domain, { status: 'awaiting', cursor: undefined, limit: DOMAIN_QUEUE_PAGE_SIZE }),
      staleTime: 15_000,
    })),
  });
  if (domains.length === 0) return { state: 'ready', rows: [] };
  // A re-read that fails keeps what was read before: the error is for a read that has nothing to show.
  if ((types.isPending && types.data === undefined) || results.some((r) => r.isPending)) return { state: 'loading', rows: [] };
  if ((types.isError && types.data === undefined) || results.some((r) => r.isError && r.data === undefined)) return { state: 'error', rows: [] };
  const rows = domains.map((domain) => {
    const mine = results.flatMap((r, i) => (pairs[i]?.domain === domain && r.data ? [r.data] : []));
    return { domain, label: mine[0]?.domain.label ?? domain, count: mine.reduce((n, d) => n + d.counts.awaiting, 0) };
  });
  return { state: 'ready', rows };
}

export function Home() {
  const styles = useStyles();
  const navigate = useNavigate();
  const types = useTypes();
  const pages = useCursorPages();
  const mine = useMySubmissionsPage(pages.cursor);
  const waiting = useWaitingSubmissions();
  const domainWork = useDomainWork();
  const user = useCurrentUser();
  const waitingItems = waiting.data?.items ?? [];
  const resumes = useDraftResumes(waitingItems.filter((i) => i.stage.id === 'draft'));
  usePageTitle('Home');

  const options: RequestTypeOption[] = (types.data ?? []).map((t) => ({
    id: t.id,
    name: t.label,
    description: t.description,
    startable: t.startable,
    startLabel: startLabelFor(t.label.trim()),
  }));

  return (
    <div className={styles.page}>
      <Text as="h1" className={styles.title}>
        {user ? `Welcome, ${user.displayName}` : 'Welcome'}
      </Text>

      <div className={styles.top}>
        {waiting.data !== undefined ? (
          <div>
            <ReReadNotice failed={waiting.isError ? [{ what: 'what is waiting for you', query: waiting }] : []} />
            <WaitingForYou items={waitingItems} resumes={resumes} domainWork={domainWork} />
          </div>
        ) : waiting.isError ? (
          <div role="alert">
            <AppMessageBar intent="error" title="We could not load what is waiting for you.">
              Your requests are safe; we just could not read this list right now.{' '}
              <AppButton variant="secondary" onClick={() => void waiting.refetch()}>
                Try again
              </AppButton>
            </AppMessageBar>
          </div>
        ) : (
          <div />
        )}

        <section aria-labelledby="start-heading" className={styles.start}>
          <Text as="h2" id="start-heading" className={styles.heading}>
            Start a request
          </Text>
          {types.isPending ? <Spinner size="tiny" label="Loading request types…" labelPosition="after" /> : null}
          {types.isError ? (
            <div role="alert">
              <AppMessageBar intent="error" title="We could not load the request types.">
                You cannot start a request until they load.{' '}
                <AppButton variant="secondary" onClick={() => void types.refetch()}>
                  Try again
                </AppButton>
              </AppMessageBar>
            </div>
          ) : null}
          {types.isSuccess ? <AppRequestTypePicker types={options} onStart={(id) => void navigate(`/new/${id}`)} /> : null}
        </section>
      </div>

      {mine.data !== undefined && mine.isError ? <ReReadNotice failed={[{ what: 'your requests', query: mine }]} /> : null}
      <YourRequests
        state={
          mine.data === undefined && mine.isPending
            ? { kind: 'loading' }
            : mine.data === undefined
              ? { kind: 'error', message: 'Your requests are safe; we just could not read them right now.', onRetry: () => void mine.refetch() }
              : { kind: 'ready', items: mine.data.items }
        }
        paging={{
          pageIndex: pages.pageIndex,
          pageSize: REQUESTS_PAGE_SIZE,
          total: mine.data?.total,
          hasNext: mine.data?.cursor !== undefined,
          loading: mine.isFetching && mine.isPlaceholderData,
          onPrevious: pages.previous,
          onNext: () => pages.next(mine.data?.cursor),
        }}
      />
    </div>
  );
}
