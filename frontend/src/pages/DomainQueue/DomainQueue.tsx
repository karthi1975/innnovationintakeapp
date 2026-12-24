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
 * A reviewer is given names and states of the IT domains on a request, never another domain's flag and never who has it: the server decides
 * that, and this page draws only what it is given. A request that arrives while the list is open waits behind "1 new. Show them." so no row
 * moves under a reader. The tab title is fixed words (the domain's name and the page), never a request.
 *
 * Motion (docs/design/MOTION-and-titles.md): `wrapTitle` and `wrapRow` are the places for the travelling title and the row that slides
 * (moments 1 and 2). Nothing here starts a movement.
 */
import { Spinner, makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import type { DomainQueueItem } from '@intake/shared/api/review';
import { Fragment, useRef, useState, type KeyboardEvent, type ReactElement, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { AppButton, AppDisclosure, AppMessageBar, AppPagination } from '../../components/common/index.ts';
import { AppPageTitle, AppReviewDesk, usePageTitle } from '../../components/layout/index.ts';
import { AppDomainBars } from '../../components/progress/index.ts';
import { countsOf } from '../../components/queue/index.ts';
import { GroupPages, GroupTitle, NewItemsNote, TruncatedNote, usePage } from '../../components/queue/AppQueueBlocks.tsx';
import { DOMAIN_QUEUE_PAGE_SIZE, useAssignFromQueue, useDomainQueue, useDomainWork } from '../../hooks/queries/useDomains.ts';
import { useMe } from '../../hooks/queries/useMe.ts';
import { useTypes } from '../../hooks/queries/useTypes.ts';
import { useCursorPages } from '../../hooks/useCursorPages.ts';
import { useMediaQuery } from '../../hooks/useMediaQuery.ts';
import { toApiFailure } from '../../services/submissionService.ts';
import { brand } from '../../theme/colors.ts';
import { density, mediaQuery, textStyle, media } from '../../theme/density.ts';
import { action, border, text } from '../../theme/semantic.ts';
import { border as box, radius } from '../../components/common/styles.ts';
import { DomainQueueDock, DomainQueuePreview, reviewHref, sinceWords } from './DomainQueuePreview.tsx';

const useStyles = makeStyles({
  // From 1024 x 660 the page is as tall as the window under the header and the desk (the last child, with `fill`) takes what the title leaves.
  page: { ...textStyle.body, display: 'flex', flexDirection: 'column', rowGap: density.gap.section, [media.desk]: { height: density.fill } },
  nav: { display: 'flex', flexWrap: 'wrap', columnGap: density.gap.inline, rowGap: density.gap.tight, margin: 0, padding: 0, listStyleType: 'none' },
  current: { fontWeight: tokens.fontWeightSemibold, ...box(brand.red), backgroundColor: brand.white },
  stack: { display: 'flex', flexDirection: 'column', rowGap: density.gap.section },
  heading: { ...textStyle.heading, margin: 0, display: 'flex', alignItems: 'baseline', columnGap: density.gap.inline, color: text.primary },
  none: { ...textStyle.body, color: text.muted, margin: 0, paddingTop: density.gap.tight },
  list: { listStyleType: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column' },
  row: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: density.gap.inline,
    rowGap: density.gap.tight,
    paddingBlock: density.pad.rowV,
    paddingInline: density.pad.rowH,
    cursor: 'pointer',
    borderBottom: `${tokens.strokeWidthThin} solid ${border.quiet}`,
    ':hover': { backgroundColor: tokens.colorNeutralBackground1Hover },
  },
  selected: { backgroundColor: tokens.colorNeutralBackground1Selected, boxShadow: `inset ${tokens.strokeWidthThickest} 0 0 ${brand.red}` },
  what: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight, minWidth: 0, flex: '1 1 auto' },
  link: {
    ...textStyle.body,
    color: action.quiet,
    fontWeight: tokens.fontWeightSemibold,
    overflowWrap: 'anywhere',
    textDecorationLine: 'none',
    ':hover': { textDecorationLine: 'underline' },
    ':focus-visible': { outlineWidth: tokens.strokeWidthThicker, outlineStyle: 'solid', outlineColor: brand.red, outlineOffset: tokens.strokeWidthThick },
  },
  number: { color: text.muted, fontWeight: tokens.fontWeightRegular },
  why: { ...textStyle.small, color: text.muted, overflowWrap: 'anywhere' },
  bars: { flexShrink: 0, whiteSpace: 'nowrap' },
  fold: { ...radius(tokens.borderRadiusMedium) },
  empty: { ...textStyle.body, color: text.muted, margin: 0 },
});

/** "security" to "Security", "projectManagement" to "Project Management" (the server's label replaces it once loaded). */
export const humanize = (id: string): string => id.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());

const line = (n: number): string => (n === 0 ? 'Nothing needs you' : `${n} ${n === 1 ? 'needs' : 'need'} you`);
/** The first sentence of why a request was asked, cut after a whole word at about 100 characters: the row says it in short, the preview in full. */
export function shortReason(reason: string): string {
  const first = reason.split(/(?<=[.!?])\s/)[0]?.trim() ?? '';
  if (first.length <= 100) return first.replace(/\.$/, '');
  const cut = first.slice(0, 100);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 1)).replace(/[\s,;:.]+$/, '')}…`;
}
const who = (item: DomainQueueItem): string => (item.assignedToMe ? 'Assigned to you' : item.assignee ? `Assigned to ${item.assignee.name}` : 'Not assigned');
const dateOf = (iso: string): string => new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

interface Wrappers {
  /** Moment 1: receives the element that holds the title, returns it wrapped. Starts no movement. */
  wrapTitle?: ((title: ReactElement, item: DomainQueueItem) => ReactNode) | undefined;
  /** Moment 2: receives the row, returns it wrapped. Starts no movement. */
  wrapRow?: ((row: ReactElement, item: DomainQueueItem) => ReactNode) | undefined;
}

interface RowProps extends Wrappers {
  item: DomainQueueItem;
  selected?: boolean | undefined;
  onSelect?: ((item: DomainQueueItem) => void) | undefined;
  /** What the second line says. */
  words: string;
}

function Row({ item, selected = false, onSelect, words, wrapTitle, wrapRow }: RowProps) {
  const styles = useStyles();
  const select = (): void => onSelect?.(item);
  const title = <span>{item.title || 'Untitled idea'}</span>;
  const row = (
    <li
      className={mergeClasses(styles.row, selected && styles.selected)}
      data-selected={selected || undefined}
      onClick={(e) => {
        if (!(e.target instanceof Element) || !e.target.closest('a,button')) select();
      }}
    >
      <span className={styles.what}>
        <Link to={reviewHref(item)} className={styles.link} data-queue-link="" aria-current={selected ? 'true' : undefined} onFocus={select}>
          <span className={styles.number}>{item.reference ?? 'Not sent yet'}</span> {wrapTitle ? wrapTitle(title, item) : title}
        </Link>
        <span className={styles.why}>{words}</span>
      </span>
      {item.domains?.length ? (
        <span className={styles.bars}>
          <AppDomainBars counts={countsOf(item.domains)} />
        </span>
      ) : null}
    </li>
  );
  return <Fragment>{wrapRow ? wrapRow(row, item) : row}</Fragment>;
}

/** Rows that stay where they are: what was on the page when it opened, plus nothing until "Show them". A row that left the open list is dropped. */
function useHeldRows(items: readonly DomainQueueItem[] | undefined, key: string) {
  const [held, setHeld] = useState<{ key: string; ids: string[] | null }>({ key, ids: null });
  let state = held;
  if (held.key !== key) {
    state = { key, ids: null };
    setHeld(state);
  }
  if (items !== undefined && state.ids === null) {
    state = { key, ids: items.map((i) => i.id) };
    setHeld(state);
  }
  const ids = state.ids ?? [];
  const byId = new Map((items ?? []).map((i) => [i.id, i]));
  const shown = ids.flatMap((id) => (byId.has(id) ? [byId.get(id) as DomainQueueItem] : []));
  const fresh = (items ?? []).filter((i) => !ids.includes(i.id)).length;
  return { shown, fresh, show: () => setHeld({ key, ids: (items ?? []).map((i) => i.id) }) };
}

export function DomainQueue(props: Wrappers = {}) {
  const styles = useStyles();
  const [params, setParams] = useSearchParams();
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
  const [selectedId, setSelectedId] = useState<string | undefined>();
  const [note, setNote] = useState<{ title: string; text: string } | null>(null);
  const [done, setDone] = useState<{ id: string; version: number } | null>(null);
  const [foldOpen, setFoldOpen] = useState(false);
  const finishedPages = useCursorPages();
  const finished = useDomainQueue(typeId, domain, 'signedOff', finishedPages.cursor, foldOpen);
  const list = useRef<HTMLUListElement>(null);

  const held = useHeldRows(work.data?.items, `${typeId}/${domain}`);
  const page = usePage(held.shown.length);
  const selected = held.shown.find((i) => i.id === selectedId) ?? held.shown[0];

  const choose = (change: Record<string, string | null>): void => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(change)) {
      if (v === null) next.delete(k);
      else next.set(k, v);
    }
    finishedPages.reset();
    setNote(null);
    setDone(null);
    setSelectedId(undefined);
    setParams(next, { replace: true });
  };

  const failure = (item: DomainQueueItem, error: unknown, what: string): void =>
    setNote({
      title: `${item.reference ?? item.title} was not ${what}.`,
      text: toApiFailure(error).status === 409 ? 'Nothing changed. It changed while you were looking, so the list was read again.' : 'Nothing changed. Try again in a moment.',
    });

  const onAssign = (item: DomainQueueItem): void => {
    const oid = me.data?.oid;
    if (!oid) return;
    setNote(null);
    assign.mutate(
      { id: item.id, oid, version: item.version },
      { onSuccess: (res) => setDone({ id: item.id, version: res.review.version }), onError: (e) => failure(item, e, 'assigned to you') },
    );
  };
  const onUndo = (item: DomainQueueItem): void => {
    if (done === null) return;
    setNote(null);
    assign.mutate({ id: item.id, oid: null, version: done.version }, { onSuccess: () => setDone(null), onError: (e) => failure(item, e, 'put back') });
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const links = Array.from(list.current?.querySelectorAll<HTMLElement>('a[data-queue-link]') ?? []);
    const at = links.indexOf(e.target as HTMLElement);
    if (at < 0) return;
    e.preventDefault();
    links[Math.min(links.length - 1, Math.max(0, at + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus();
  };

  const loading = me.isPending || types.isPending || (domain !== undefined && typeId !== undefined && work.isPending);
  const failed = me.isError || types.isError || work.isError;
  const needsYou = held.shown.length;
  const wordsFor = (i: DomainQueueItem): string => {
    const why = shortReason(i.routedReason) || 'No reason recorded';
    return `${i.reviewStatus === 'awaiting' ? '' : 'Needs another look. '}${why}${why.endsWith('…') ? '' : '.'} ${sinceWords(i.ageDays)} · ${who(i)}`;
  };

  const listBody = (
    <div className={styles.stack}>
      <NewItemsNote newItems={held.fresh > 0 ? { count: held.fresh, onShow: held.show } : undefined} />
      <section aria-label="Needs you">
        <h2 className={styles.heading}>
          <GroupTitle title="Needs you" count={needsYou} />
        </h2>
        {needsYou === 0 ? (
          <p className={styles.none}>Nothing needs you right now.</p>
        ) : (
          <ul ref={list} className={styles.list} onKeyDown={onKeyDown} aria-label="Requests. Up and Down move between them, Enter opens one.">
            {held.shown.slice(page.start, page.end).map((item) => (
              <Row key={item.id} item={item} selected={desk && item.id === selected?.id} onSelect={(i) => setSelectedId(i.id)} words={wordsFor(item)} {...props} />
            ))}
          </ul>
        )}
        <GroupPages label="Needs you pages" page={page} total={needsYou} />
        <TruncatedNote truncated={work.data?.cut} />
      </section>
    </div>
  );

  const fold = (
    <div className={styles.fold}>
      <AppDisclosure title="Finished" count={work.data?.counts.signedOff} onToggle={setFoldOpen}>
        {foldOpen ? (
          finished.isPending ? (
            <Spinner size="tiny" label="Loading the finished requests…" labelPosition="after" />
          ) : finished.isError ? (
            <p className={styles.empty}>We could not load the finished requests.</p>
          ) : finished.data.items.length === 0 ? (
            <p className={styles.empty}>Nothing is finished yet.</p>
          ) : (
            <>
              <ul className={styles.list}>
                {finished.data.items.map((item) => (
                  <Row key={item.id} item={item} words={item.signedOff ? `Signed off by ${item.signedOff.by} on ${dateOf(item.signedOff.at)}` : 'Signed off'} {...props} />
                ))}
              </ul>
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
        ) : null}
      </AppDisclosure>
    </div>
  );

  const body = (
    <>
      {listBody}
      {fold}
    </>
  );

  return (
    <div className={styles.page}>
      <AppPageTitle title={label ? `${label} review queue` : 'Domain queue'} line={work.isSuccess ? line(needsYou) : undefined} wrapTitle={undefined} stay={false} />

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

      {loading && !failed ? <Spinner size="tiny" label="Loading the queue…" labelPosition="after" /> : null}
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

      {!me.isPending && domains.length === 0 ? <p className={styles.empty}>You do not review for any IT domain.</p> : null}

      {work.isSuccess && desk && selected ? (
        <AppReviewDesk
          fill
          split={3}
          startHeadingUnseen
          workHeadingUnseen
          requestHeading="Requests"
          requestBody={body}
          workHeading="Preview"
          workBody={<DomainQueuePreview item={selected} />}
          signOff={
            <DomainQueueDock
              item={selected}
              busy={assign.isPending}
              onAssign={() => onAssign(selected)}
              done={done?.id === selected.id ? { text: `Assigned to you. Anyone in ${label ?? 'this domain'} can still sign off.`, undo: { label: 'Undo', onUndo: () => onUndo(selected) } } : undefined}
            />
          }
        />
      ) : null}
      {work.isSuccess && !(desk && selected) ? body : null}
    </div>
  );
}
