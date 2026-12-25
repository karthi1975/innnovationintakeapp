/**
 * "On its way": every request that is not waiting on the person, each once, with one line on where it is and what comes next (S22).
 * The title travels to the request page (moment 1). The list is paged ten at a time over what Home has read.
 */
import { Spinner, Text, makeStyles, tokens } from '@fluentui/react-components';
import type { SubmissionListItem } from '@intake/shared/api/submissions';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { AppButton, AppLink, AppMessageBar, AppPagination } from '../../components/common/index.ts';
import { AppTravelTitle, useTravel } from '../../components/motion/index.ts';
import { AppDomainBars } from '../../components/progress/index.ts';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { HomeRow } from './HomeRow.tsx';
import { whereOf } from './rowWords.ts';

export type YourRequestsState =
  | { kind: 'loading' }
  | { kind: 'error'; message: string; onRetry: () => void }
  | {
      kind: 'ready';
      items: readonly SubmissionListItem[];
      more?: (() => void) | undefined;
      moreBusy?: boolean | undefined;
      moreFailed?: boolean | undefined;
      moreMain?: boolean | undefined;
    };

export const ON_ITS_WAY_PAGE = 10;

const useStyles = makeStyles({
  // A title is regular weight, as in the mock-up; the link look (colour, underline) stays.
  title: { fontWeight: tokens.fontWeightRegular },
  region: { display: 'flex', flexDirection: 'column', rowGap: density.gap.inline },
  heading: { ...textStyle.heading },
  muted: { color: brand.slateGray },
  list: { listStyleType: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column' },
});

/** The list region: "On its way" beside "Needs you", or "Your requests" when nothing needs the person. Loading, error, empty and list each in words. */
export function YourRequests({ state, needsYou = false }: { state: YourRequestsState; /** Something else needs the person: the region is "On its way". */ needsYou?: boolean }) {
  const styles = useStyles();
  const navigate = useNavigate();
  const go = useTravel();
  const [page, setPage] = useState(0);
  const items = state.kind === 'ready' ? state.items : [];
  // A re-read can leave fewer requests than before: a page beyond the end is the last one.
  const last = Math.max(0, Math.ceil(items.length / ON_ITS_WAY_PAGE) - 1);
  const at = Math.min(page, last);
  const shown = items.slice(at * ON_ITS_WAY_PAGE, (at + 1) * ON_ITS_WAY_PAGE);
  return (
    <section aria-labelledby="your-requests-heading" className={styles.region}>
      <Text as="h2" id="your-requests-heading" className={styles.heading}>
        {needsYou ? 'On its way' : 'Your requests'}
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
      {state.kind === 'ready' && items.length === 0 ? (
        state.more !== undefined || state.moreFailed ? (
          <Text className={styles.muted}>Your older requests have not been read yet.</Text>
        ) : needsYou ? (
          <Text className={styles.muted}>Nothing else is on its way.</Text>
        ) : (
          <Text className={styles.muted}>You have not sent a request yet. When you send one, it appears here with where it is up to.</Text>
        )
      ) : null}
      {state.kind === 'ready' && items.length > 0 ? (
        <>
          <ul className={styles.list}>
            {shown.map((r) => {
              const href = `/submissions/${r.id}`;
              return (
                <HomeRow
                  key={r.id}
                  title={
                    <AppTravelTitle id={r.id}>
                      <AppLink
                        to={href}
                        className={styles.title}
                        onClick={(e) => {
                          if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                          e.preventDefault();
                          go(r.id, () => void navigate(href));
                        }}
                      >
                        {r.title || 'Untitled idea'}
                      </AppLink>
                    </AppTravelTitle>
                  }
                  small={[whereOf(r).now, r.reference].filter(Boolean).join(' ')}
                  bars={r.progress ? <AppDomainBars counts={r.progress} /> : undefined}
                />
              );
            })}
          </ul>
          {items.length > ON_ITS_WAY_PAGE ? (
            <AppPagination
              label="Your requests pages"
              noun="requests"
              count={shown.length}
              pageIndex={at}
              pageSize={ON_ITS_WAY_PAGE}
              total={items.length}
              hasNext={(at + 1) * ON_ITS_WAY_PAGE < items.length}
              onPrevious={() => setPage(Math.max(0, at - 1))}
              onNext={() => setPage(at + 1)}
            />
          ) : null}
        </>
      ) : null}
      {state.kind === 'ready' ? (
        <>
          {state.moreFailed ? (
            <div role="alert">
              <AppMessageBar intent="error" title="We could not load older requests.">
                Your requests are safe.{' '}
                <AppButton variant="secondary" onClick={state.more}>
                  Try again
                </AppButton>
              </AppMessageBar>
            </div>
          ) : state.more ? (
            <div>
              <AppButton variant={state.moreMain ? 'primary' : 'secondary'} disabledFocusable={state.moreBusy === true} onClick={state.more}>
                Show older requests
              </AppButton>
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
