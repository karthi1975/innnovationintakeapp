/**
 * DomainQueue (`/domains`, for IT domain reviewers): the requests routed to the signed-in reviewer's domain(s), in the calm look of the
 * review page (ARCH-all-screens, Screens 1 and ADR-S5).
 *
 *   "Security review queue", and one line under it ("2 need you"). One group, "Needs you": a request waiting for this domain and a request
 *   that needs another look, oldest first, 25 to a page. Finished requests are in a fold that is not read until it opens, and read only.
 *   A person with two domains switches between them. From 1024 x 660 the selected request is previewed beside the list with one strong
 *   step, "Open the review", and a quiet "Assign to me" that says so in place with Undo (a release the server allows: the review is never
 *   locked, D-45). Below that the preview is not drawn and pressing a row opens the review.
 *
 * The list is the shared one (`components/queue`: the board from 1024 x 660, the blocks below it). A reviewer is given names and states of
 * the IT domains on a request, never another domain's flag and never who has it: the server decides that, and this page draws only what it
 * is given. What arrives while the list is open waits: a request by somebody else is "1 new. Show them.", and one on screen that changed
 * or left is "The list has changed. Show it." The person's own step (assign, Undo) never says either. The tab title is fixed words.
 *
 * Motion (docs/design/MOTION-and-titles.md): 1, the title travels from the row, or from the preview, to the review page's heading and
 * back (the same request id as the heading's); 2, "Show them" slides the rows below the new ones; 7, the fold of the finished requests;
 * 8, the done note (in `AppDoneNote`). Reduced motion makes none of them.
 */
import { Spinner, makeStyles, tokens } from '@fluentui/react-components';
import type { DomainQueueItem } from '@intake/shared/api/review';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { reviewScope, stepVersionOf, takeStep } from '../../hooks/stepRecord.ts';
import { flushSync } from 'react-dom';
import { useNavigate, useSearchParams } from 'react-router';
import { AppButton, AppMessageBar, AppPagination } from '../../components/common/index.ts';
import { AppPageTitle, AppReviewDesk, usePageTitle } from '../../components/layout/index.ts';
import { AppMovingRow, AppTravelTitle, useOwnAction, useTravel } from '../../components/motion/index.ts';
import { AppQueueBlocks, AppQueueBoard, focusAfterShow, useQueueSelection, type QueueGroup, type QueueRow } from '../../components/queue/index.ts';
import { DOMAIN_QUEUE_PAGE_SIZE, useAssignFromQueue, useDomainQueue, useDomainWork } from '../../hooks/queries/useDomains.ts';
import { meUnreadable, useMe } from '../../hooks/queries/useMe.ts';
import { useTypes } from '../../hooks/queries/useTypes.ts';
import { useCursorPages } from '../../hooks/useCursorPages.ts';
import { useMediaQuery } from '../../hooks/useMediaQuery.ts';
import { toApiFailure } from '../../services/submissionService.ts';
import { brand } from '../../theme/colors.ts';
import { density, mediaQuery, textStyle, media } from '../../theme/density.ts';
import { text } from '../../theme/semantic.ts';
import { border as box } from '../../components/common/styles.ts';
import { DomainQueueDock, DomainQueuePreview, reviewHref, sinceWords } from './DomainQueuePreview.tsx';
import { FinishedFold } from './FinishedFold.tsx';
import { ReReadNotice } from '../../components/reviewer/rereads.tsx';
import { dayWords } from '../../components/common/dates.ts';

const useStyles = makeStyles({
  // From 1024 x 660 the page is as tall as the window under the header and the desk (the last child, with `fill`) takes what the title leaves.
  page: { ...textStyle.body, display: 'flex', flexDirection: 'column', rowGap: density.gap.section, [media.desk]: { height: density.fill } },
  nav: { display: 'flex', flexWrap: 'wrap', columnGap: density.gap.inline, rowGap: density.gap.tight, margin: 0, padding: 0, listStyleType: 'none' },
  current: { fontWeight: tokens.fontWeightSemibold, ...box(brand.red), backgroundColor: brand.white },
  stack: { display: 'flex', flexDirection: 'column', rowGap: density.gap.section },
  empty: { ...textStyle.body, color: text.muted, margin: 0 },
});

/** "security" to "Security", "projectManagement" to "Project Management" (the server's label replaces it once loaded). */
export const humanize = (id: string): string => id.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());

const line = (n: number): string => (n === 0 ? 'Nothing needs you' : `${n} ${n === 1 ? 'needs' : 'need'} you`);
/** The first sentence of a reason, without its full stop. */
const firstSentence = (reason: string): string => (reason.split(/(?<=[.!?])\s/)[0] ?? '').trim().replace(/\.$/, '');

/**
 * What each row says about why it is here: only what differs from the other rows, in at most 6 whole words. The words every row shares
 * (the rule that asked for the review) are left out: they are said in full in the preview, and said again on every row they made the
 * rows look alike. Rows with the same reason say nothing about it; one row alone says its first 6 words.
 */
export function distinctReasons(reasons: readonly string[]): string[] {
  const words = reasons.map((r) => firstSentence(r).split(/\s+/).filter(Boolean));
  const shared = (() => {
    if (words.length < 2) return 0;
    const first = words[0] ?? [];
    let n = 0;
    while (n < first.length && words.every((w) => w[n] === first[n])) n += 1;
    return n;
  })();
  return words.map((w) => {
    const rest = w.slice(shared);
    if (rest.length === 0) return '';
    const head = rest.slice(0, 6).join(' ').replace(/[\s,;:.]+$/, '');
    return rest.length > 6 ? `${head}…` : head;
  });
}
const who = (item: DomainQueueItem): string => (item.assignedToMe ? 'Assigned to you' : item.assignee ? `Assigned to ${item.assignee.name}` : 'Not assigned');
const dateOf = (iso: string): string => dayWords(iso, { year: 'always' });

/** A row of the shared list, with the request it came from (it comes back in `hrefFor`, `open`, `wrapTitle`). */
interface Line extends QueueRow {
  item: DomainQueueItem;
}
const lineOf = (item: DomainQueueItem, words: string): Line => ({
  id: item.id,
  title: item.title || 'Untitled idea',
  reference: item.reference ?? 'Not sent yet',
  domains: item.domains,
  words,
  item,
});

/**
 * Rows that stay where they are: what was on the page when it opened. Who has a request and its version are read live (they are what the
 * person's own step changes, and never move a row). A request by somebody else waits behind "N new. Show them.", and one on screen that
 * changed its status or its reason, or left the list, behind "The list has changed. Show it."
 */
function useHeldRows(latest: readonly DomainQueueItem[] | undefined, key: string, domain: string | undefined) {
  const [held, setHeld] = useState<{ key: string; items: readonly DomainQueueItem[] | null }>({ key, items: null });
  let state = held;
  if (held.key !== key) {
    state = { key, items: null };
    setHeld(state);
  }
  if (latest !== undefined && state.items === null) {
    state = { key, items: latest };
    setHeld(state);
  }
  const kept = state.items ?? [];
  const now = new Map((latest ?? []).map((i) => [i.id, i]));
  const shown = kept.map((i) => {
    const l = now.get(i.id);
    if (!l) return i;
    const { assignee, ...rest } = i;
    void assignee; // replaced by the live one
    return { ...rest, assignedToMe: l.assignedToMe, version: l.version, ...(l.assignee ? { assignee: l.assignee } : {}) };
  });
  const have = new Set(kept.map((i) => i.id));
  const addedIds = (latest ?? []).filter((i) => !have.has(i.id)).map((i) => i.id);
  const changedIds = kept
    .filter((i) => {
      const l = now.get(i.id);
      return l === undefined || l.reviewStatus !== i.reviewStatus || l.routedReason !== i.routedReason;
    })
    .map((i) => i.id);
  // The reviewer's own step (hooks/stepRecord): each request that changed, or arrived (a withdrawal brings one back), has a step on record
  // and is now at exactly the version the step left it at, or has left the list because of it. Anything else is somebody else's change.
  const scope = reviewScope(domain ?? '');
  const mineAll = (ids: string[]): boolean =>
    ids.every((id) => {
      const at = stepVersionOf(id, scope);
      const l = now.get(id);
      return at !== undefined && (l === undefined || l.version === at);
    });
  const own = changedIds.length + addedIds.length > 0 && mineAll(changedIds) && mineAll(addedIds);
  const added = own ? 0 : addedIds.length;
  const changed = changedIds.length > 0 && !own;
  return { shown, added, changed, ownStep: own, ownIds: [...changedIds, ...addedIds], changedIds, addedIds, show: () => setHeld({ key, items: latest ?? [] }) };
}

export function DomainQueue() {
  const styles = useStyles();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const go = useTravel();
  const own = useOwnAction();
  const me = useMe();
  const types = useTypes();
  const domains = me.data?.domains ?? [];
  const domain = domains.find((d) => d === params.get('domain')) ?? domains[0];
  const queueTypes = (types.data ?? []).filter((t) => t.publishedVersion !== null);
  const typeId = queueTypes.find((t) => t.id === params.get('type'))?.id ?? queueTypes[0]?.id;
  const work = useDomainWork(typeId, domain);
  const label = work.data?.domain.label ?? (domain ? humanize(domain) : undefined);
  usePageTitle(label ? `${label} review queue` : 'Domain queue');
  const assign = useAssignFromQueue(typeId ?? '', domain ?? '');
  const desk = useMediaQuery(mediaQuery.desk);
  const [note, setNote] = useState<{ title: string; text: string } | null>(null);
  const [done, setDone] = useState<{ id: string; version: number; from?: string } | null>(null);
  const [foldOpen, setFoldOpen] = useState(false);
  // Which of the two named the title that travels: only that one carries the name (one name, one element).
  const [from, setFrom] = useState<'row' | 'preview'>('row');
  const finishedPages = useCursorPages();
  const finished = useDomainQueue(typeId, domain, 'signedOff', finishedPages.cursor, foldOpen);

  const held = useHeldRows(work.data?.items, `${typeId}/${domain}`, domain);
  // Moment 2: the reviewer's own step is shown at once, the row sliding, and says nothing. (Out of the effect: the move measures, changes, measures.)
  const ownApplied = useRef<readonly DomainQueueItem[] | undefined>(undefined);
  useEffect(() => {
    if (!held.ownStep || ownApplied.current === work.data?.items) return;
    ownApplied.current = work.data?.items;
    const scope = reviewScope(domain ?? '');
    queueMicrotask(() =>
      own(() => {
        held.ownIds.forEach((id) => takeStep(id, scope));
        held.show();
      }),
    );
  });
  // One selection for the page: the arrival from a review, the person's choice, the next row, and focus (components/queue).
  const selection = useQueueSelection('/domains', held.shown.map((i) => i.id), work.data !== undefined, undefined, `${typeId}/${domain}`);
  const selected = held.shown.find((i) => i.id === selection.selectedId) ?? held.shown[0];

  const choose = (change: Record<string, string | null>): void => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(change)) {
      if (v === null) next.delete(k);
      else next.set(k, v);
    }
    finishedPages.reset();
    setNote(null);
    setDone(null);
    selection.select(undefined);
    setParams(next, { replace: true });
  };

  const failure = (item: DomainQueueItem, error: unknown, what: string): void =>
    setNote({
      title: `${item.reference ?? item.title} was not ${what}.`,
      text: toApiFailure(error).status === 409 ? 'You did not get it. Somebody changed it first.' : 'Nothing changed. Try again in a moment.',
    });

  const onAssign = (item: DomainQueueItem): void => {
    const oid = me.data?.oid;
    if (!oid) return;
    setNote(null);
    assign.mutate(
      { id: item.id, oid, version: item.version },
      { onSuccess: (res) => setDone({ id: item.id, version: res.review.version, ...(item.assignee && !item.assignedToMe ? { from: item.assignee.name } : {}) }), onError: (e) => failure(item, e, 'assigned to you') },
    );
  };
  const onUndo = (item: DomainQueueItem): void => {
    if (done === null) return;
    setNote(null);
    assign.mutate({ id: item.id, oid: null, version: done.version }, { onSuccess: () => setDone(null), onError: (e) => failure(item, e, 'put back') });
  };

  // Moment 1: a plain press opens the review and the title travels; a press with a modifier key follows the link as it is.
  const openReview = (id: string, href: string, source: 'row' | 'preview'): void => {
    flushSync(() => setFrom(source));
    selection.opened(id);
    go(id, () => void navigate(href));
  };
  // Only the title that was pressed carries the request's name (one name, one element at every moment, as in the work queue).
  const wrapRowTitle = (title: ReactElement<{ className?: string | undefined }>, row: Line): ReactElement =>
    from === 'row' ? <AppTravelTitle id={row.id}>{title}</AppTravelTitle> : title;
  // Moment 2: marked, so that a step of the person's own that moves rows ("Show them") slides each to its place.
  const wrapRow = (row: ReactElement<Record<string, unknown>>, line: Line): ReactElement => <AppMovingRow id={line.id}>{row}</AppMovingRow>;

  const loading = me.isPending || types.isPending || (domain !== undefined && typeId !== undefined && work.isPending);
  // A read that fails with nothing to show is the full error; a re-read that fails keeps the list under a notice (as the work queue does).
  const hasList = work.data !== undefined;
  const failed = meUnreadable(me) || (types.isError && types.data === undefined) || (work.isError && !hasList);
  const needsYou = held.shown.length;
  const reasons = distinctReasons(held.shown.map((i) => i.routedReason));
  const wordsFor = (i: DomainQueueItem, at: number): string => {
    const why = reasons[at] ?? '';
    return `${i.reviewStatus === 'awaiting' ? '' : 'Needs another look. '}${why ? `${why}${why.endsWith('…') ? '' : '.'} ` : ''}${sinceWords(i.ageDays)} · ${who(i)}`;
  };

  const groups: QueueGroup<Line>[] = [{ key: 'needs', title: 'Needs you', none: 'Nothing needs you right now.', rows: held.shown.map((i, at) => lineOf(i, wordsFor(i, at))) }];
  const newItems = held.added > 0 || held.changed ? { count: held.added, changed: held.changed, onShow: () => {
      focusAfterShow([...held.addedIds, ...held.changedIds]);
      own(held.show);
    } } : undefined;
  const common = {
    groups,
    hrefFor: (r: Line) => reviewHref(r.item),
    emptyText: 'Nothing needs you right now.',
    truncated: work.data?.cut === true,
    newItems,
    wrapTitle: wrapRowTitle,
    wrapRow,
    open: (r: Line, href: string) => openReview(r.id, href, 'row'),
  };

  const finishedGroups: QueueGroup<Line>[] = [
    { key: 'finished', title: 'Signed off', titleUnseen: true, none: 'Nothing is finished yet.', rows: (finished.data?.items ?? []).map((i) => lineOf(i, i.signedOff ? `Signed off by ${i.signedOff.by} on ${dateOf(i.signedOff.at)}` : 'Signed off')) },
  ];
  // What is in the fold stays while it closes, so that it closes in place; it is only read once it has been opened.
  const finishedBody = finished.data ? (
    finished.data.items.length === 0 ? (
      <p className={styles.empty}>Nothing is finished yet.</p>
    ) : (
      <>
        <AppQueueBlocks barsNote={false} groups={finishedGroups} hrefFor={common.hrefFor} wrapTitle={wrapRowTitle} open={common.open} />
        <AppPagination
          label="Finished pages"
          noun="requests"
          pageIndex={finishedPages.pageIndex}
          pageSize={DOMAIN_QUEUE_PAGE_SIZE}
          count={finished.data.items.length}
          total={finished.data.total}
          hasNext={finished.data.cursor !== undefined}
          loading={finished.isFetching && finished.isPlaceholderData}
          onPrevious={finishedPages.previous}
          onNext={() => finishedPages.next(finished.data.cursor)}
        />
      </>
    )
  ) : finished.isError ? (
    <p className={styles.empty}>We could not load the finished requests.</p>
  ) : foldOpen ? (
    <Spinner size="tiny" label="Loading the finished requests…" labelPosition="after" />
  ) : null;

  const body = (
    <div className={styles.stack}>
      {desk ? <AppQueueBoard {...common} selectedId={selected?.id} onSelect={(r) => selection.select(r.id)} /> : <AppQueueBlocks {...common} />}
      <FinishedFold title="Finished" count={work.data?.counts.signedOff} open={foldOpen} onToggle={setFoldOpen}>
        {finishedBody}
      </FinishedFold>
    </div>
  );

  return (
    <div className={styles.page}>
      <AppPageTitle title={label ? `${label} review queue` : 'Domain queue'} line={hasList ? line(needsYou) : undefined} stay={false} />

      {domains.length > 1 ? (
        <nav aria-label="IT domains">
          <ul className={styles.nav}>
            {domains.map((d) => (
              <li key={d}>
                <AppButton variant="secondary" className={d === domain ? styles.current : undefined} aria-current={d === domain ? 'true' : undefined} onClick={() => choose({ domain: d })}>
                  {d === domain ? (label ?? humanize(d)) : humanize(d)}
                </AppButton>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
      {queueTypes.length > 1 ? (
        <nav aria-label="Request types">
          <ul className={styles.nav}>
            {queueTypes.map((t) => (
              <li key={t.id}>
                <AppButton variant="secondary" className={t.id === typeId ? styles.current : undefined} aria-current={t.id === typeId ? 'true' : undefined} onClick={() => choose({ type: t.id })}>
                  {t.label}
                </AppButton>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}

      {note ? (
        <div role="alert">
          <AppMessageBar intent="error" title={note.title}>
            {note.text}
          </AppMessageBar>
        </div>
      ) : null}

      {loading && !failed && !hasList ? <Spinner size="tiny" label="Loading the queue…" labelPosition="after" /> : null}
      {failed ? (
        <div role="alert">
          <AppMessageBar intent="error" title="We could not load the queue.">
            {work.isError ? toApiFailure(work.error).message : 'Try again in a moment.'}{' '}
            <AppButton variant="secondary" onClick={() => void work.refetch()}>
              Try again
            </AppButton>
          </AppMessageBar>
        </div>
      ) : null}

      {hasList ? <ReReadNotice failed={work.isError ? [{ what: 'the queue', query: work }] : []} /> : null}

      {!me.isPending && domains.length === 0 ? <p className={styles.empty}>You do not review for any IT domain.</p> : null}

      {hasList && desk && selected ? (
        <AppReviewDesk
          fill
          split={3}
          startHeadingUnseen
          workHeadingUnseen
          requestHeading="Requests"
          requestBody={body}
          workHeading="Preview"
          workBody={<DomainQueuePreview item={selected} wrapTitle={from === 'preview' ? (title) => <AppTravelTitle id={selected.id}>{title}</AppTravelTitle> : undefined} />}
          signOff={
            <DomainQueueDock
              item={selected}
              busy={assign.isPending}
              onOpen={(href) => openReview(selected.id, href, 'preview')}
              onAssign={() => onAssign(selected)}
              done={
                done?.id === selected.id
                  ? done.from
                    ? // Taken from a colleague: there is no way to give it back, so no Undo is offered.
                      { text: `Taken over from ${done.from}.` }
                    : { text: `Assigned to you. Anyone in ${label ?? 'this domain'} can still sign off.`, undo: { label: 'Undo', onUndo: () => onUndo(selected) } }
                  : undefined
              }
            />
          }
        />
      ) : null}
      {hasList && !(desk && selected) ? body : null}
    </div>
  );
}
