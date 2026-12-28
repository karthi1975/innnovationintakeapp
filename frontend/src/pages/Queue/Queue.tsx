/**
 * Queue (`/`, for the intake team): the coordinator's home. One list of every open request of a type, in two groups: "Needs you" and
 * "Waiting on others", oldest first, 25 to a group (ARCH-all-screens Screens 1, ADR-S1). From 1024 x 660 the list sits beside a preview of
 * the selected request with one strong button, the next step; below that the list is blocks and pressing one opens the request.
 *
 * What is on screen stays: a newer list that has more requests waits behind "2 new. Show them." and no row moves by itself. A person's own
 * step (assigning) may change a row. When the server has no work list (404) the old list, one stage at a time, is shown instead.
 *
 * HCI: Perceptibility (who needs what, in words, with the count), Flexibility (arrow keys, one link per row), Constraints (nothing moves under
 * a reader), Learned helplessness (loading, empty, failed and failed re-read each in words), Tolerance (a failed assign changes nothing;
 * Undo puts the request back as it was).
 */
import { Checkmark16Regular } from '@fluentui/react-icons';
import { Spinner, Text, makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import type { QueueItem, WorkItem, WorkListResponse } from '@intake/shared/api/workspace';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { flushSync } from 'react-dom';
import { useNavigate, useSearchParams } from 'react-router';
import { AppMovingRow, AppTravelTitle, useOwnAction, useTravel } from '../../components/motion/index.ts';
import { AppButton, AppLink, AppMessageBar, AppPagination } from '../../components/common/index.ts';
import { border, pad, radius } from '../../components/common/styles.ts';
import { AppPageTitle } from '../../components/layout/AppPageTitle.tsx';
import { AppReviewDesk } from '../../components/layout/AppReviewDesk.tsx';
import { AppQueueBlocks, AppQueueBoard, focusAfterShow, groupsOf, useQueueSelection, workGroups, type WorkRow } from '../../components/queue/index.ts';
import { ReReadNotice } from '../../components/reviewer/rereads.tsx';
import { usePageTitle } from '../../components/layout/usePageTitle.ts';
import { QUEUE_PAGE_SIZE, WORK_KEY, useAssignToMe, useQueuePage, useStageCounts, useStaffDefinition, useWorkAssign, useWorkList } from '../../hooks/queries/useQueues.ts';
import { useMe } from '../../hooks/queries/useMe.ts';
import { stepVersionOf, takeStep } from '../../hooks/stepRecord.ts';
import { useMediaQuery } from '../../hooks/useMediaQuery.ts';
import { queueService } from '../../services/queueService.ts';
import { useTypes } from '../../hooks/queries/useTypes.ts';
import { useCursorPages } from '../../hooks/useCursorPages.ts';
import { toApiFailure } from '../../services/submissionService.ts';
import { brand } from '../../theme/colors.ts';
import { border as edge } from '../../theme/semantic.ts';
import { density, media, mediaQuery, textStyle, visuallyHidden } from '../../theme/density.ts';
import { QueuePreviewBody, QueuePreviewDock, nextStep } from './QueuePreview.tsx';
import { dayWords } from '../../components/common/dates.ts';

const useStyles = makeStyles({
  // In two panes the page is as tall as the window under the header and the desk takes what the title leaves.
  page: { display: 'flex', flexDirection: 'column', rowGap: density.gap.section },
  pageDesk: { [media.desk]: { height: density.fill } },
  listSide: { display: 'flex', flexDirection: 'column', rowGap: density.gap.section, paddingRight: density.gap.inline },
  top: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: density.gap.section, rowGap: density.gap.tight },
  title: { ...textStyle.pageTitle },
  nav: { display: 'flex', flexWrap: 'wrap', columnGap: density.gap.inline, rowGap: density.gap.tight, margin: 0, padding: 0, listStyleType: 'none' },
  stage: { fontWeight: tokens.fontWeightRegular },
  // The chosen tab keeps its red edge when it is hovered or pressed (the button's own hover and press colour the edge otherwise).
  stageCurrent: { fontWeight: tokens.fontWeightSemibold, ...border(brand.red), backgroundColor: brand.white, ':hover': border(brand.red), ':active': border(brand.red) },
  // The colour of the button it sits in, so it stays readable when the button is hovered or current.
  count: { color: 'inherit', marginLeft: density.gap.tight },
  linkTitle: { display: 'block', color: brand.bodyText, fontWeight: tokens.fontWeightRegular, textDecorationLine: 'none' },
  scroller: { overflowX: 'auto', ...border(brand.saltFlat), ...radius(tokens.borderRadiusMedium), backgroundColor: brand.white },
  table: { width: '100%', borderCollapse: 'collapse', ...textStyle.body },
  caption: { ...visuallyHidden },
  th: { textAlign: 'left', ...textStyle.small, fontWeight: tokens.fontWeightSemibold, color: brand.slateGray, ...pad(density.pad.rowV, density.pad.rowH), borderBottomWidth: tokens.strokeWidthThin, borderBottomStyle: 'solid', borderBottomColor: brand.saltFlat, whiteSpace: 'nowrap' },
  td: { ...pad(density.gap.tight, density.pad.rowH), height: density.size.row, boxSizing: 'border-box', borderBottomWidth: tokens.strokeWidthThin, borderBottomStyle: 'solid', borderBottomColor: brand.saltFlat, verticalAlign: 'middle' },
  titleCell: { fontWeight: tokens.fontWeightSemibold, minWidth: density.width.term },
  muted: { color: brand.slateGray },
  actionCell: { textAlign: 'right', whiteSpace: 'nowrap' },
  hidden: { ...visuallyHidden },
  empty: { ...border(edge.quiet), ...radius(tokens.borderRadiusLarge), ...pad(density.pad.cardV, density.pad.cardH), backgroundColor: brand.white },
});

const plural = (n: number, unit: string): string => `${n} ${unit}${n === 1 ? '' : 's'}`;
/** Age as a person says it: "today", "3 days", "5 weeks", "11 months", "1 year". The exact date is the tooltip. */
const ageWords = (days: number): string => {
  if (days <= 0) return 'Today';
  if (days < 14) return plural(days, 'day');
  if (days < 60) return plural(Math.floor(days / 7), 'week');
  if (days < 365) return plural(Math.floor(days / 30.44), 'month');
  return plural(Math.floor(days / 365.25), 'year');
};
const sinceText = (iso: string): string => {
  const at = new Date(iso);
  return Number.isNaN(at.getTime()) ? '' : `In this stage since ${dayWords(iso, { year: 'always' })}`;
};

/**
 * What a row needs, in the stage's words. The server says "Waiting for you" for every request assigned to the
 * analyst; the stage says what it is waiting for. Anything else the server says is shown as it is.
 */
const attentionWords = (reason: string, stageId: string): string => {
  if (reason === 'Waiting for the person who submitted it') return 'Waiting for the submitter';
  if (reason !== 'Waiting for you') return reason;
  if (stageId === 'triage') return 'New — needs triage';
  if (stageId === 'assessment') return 'Assessment in progress';
  if (stageId === 'moreInfo') return 'Waiting for the submitter';
  return reason;
};

/** The old list: one stage at a time, with the stage tabs and their counts. Shown only when the server has no work list. */
function StageList({ typeId, publishedVersion, mine }: { typeId: string | undefined; publishedVersion: number | undefined; mine: boolean }) {
  const styles = useStyles();
  const [params, setParams] = useSearchParams();
  const definition = useStaffDefinition(typeId, publishedVersion);
  const stages = (definition.data?.workflow.stages ?? []).filter((s) => s.queue);
  const stageId = stages.find((s) => s.id === params.get('stage'))?.id ?? stages[0]?.id;
  const counts = useStageCounts(typeId, stages.map((s) => s.id));
  const pages = useCursorPages();
  const list = useQueuePage(typeId, stageId, mine, pages.cursor);
  const assign = useAssignToMe(typeId ?? '');
  const [note, setNote] = useState<{ kind: 'ok' | 'error'; title: string; text: string } | null>(null);

  const choose = (change: Record<string, string | null>): void => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(change)) {
      if (v === null) next.delete(k);
      else next.set(k, v);
    }
    pages.reset();
    setNote(null);
    setParams(next, { replace: true });
  };

  const onAssign = (item: QueueItem): void => {
    const name = item.reference ?? item.title;
    setNote(null);
    assign.mutate(item, {
      onSuccess: () => setNote({ kind: 'ok', title: `${name} assigned to you. Stage unchanged.`, text: '' }),
      onError: (error) =>
        setNote({
          kind: 'error',
          title: `${name} was not assigned to you.`,
          text: toApiFailure(error).status === 409 ? 'You did not get it. Somebody changed it first.' : 'Nothing changed. Try again in a moment.',
        }),
    });
  };

  const loadingFirst = (typeId !== undefined && definition.isPending) || (stageId !== undefined && list.isPending);
  const failed = (definition.isError && definition.data === undefined) || (list.isError && list.data === undefined);
  const retry = (): void => {
    if (definition.isError) void definition.refetch();
    if (list.isError) void list.refetch();
  };
  const items = list.data?.items ?? [];

  return (
    <div className={styles.page}>
      {stages.length > 0 ? (
        <nav aria-label="Stages">
          <ul className={styles.nav}>
            {stages.map((s) => {
              const n = counts.get(s.id);
              return (
                <li key={s.id}>
                  <AppButton variant="secondary" className={s.id === stageId ? styles.stageCurrent : styles.stage} aria-current={s.id === stageId ? 'true' : undefined} onClick={() => choose({ stage: s.id })}>
                    {s.label}
                    {n === undefined ? null : <span className={styles.count}>{n}</span>}
                  </AppButton>
                </li>
              );
            })}
          </ul>
        </nav>
      ) : null}

      <div role="status" aria-live="polite">
        {note?.kind === 'ok' ? <Text>{note.title}</Text> : null}
      </div>
      {note?.kind === 'error' ? (
        <div role="alert">
          <AppMessageBar intent="error" title={note.title}>
            {note.text}
          </AppMessageBar>
        </div>
      ) : null}

      {loadingFirst && !failed ? <Spinner size="tiny" label="Loading the queue…" labelPosition="after" /> : null}
      {failed ? (
        <div role="alert">
          <AppMessageBar intent="error" title="We could not load the queue.">
            {list.isError ? toApiFailure(list.error).message : 'Try again in a moment.'}{' '}
            <AppButton variant="secondary" onClick={retry}>
              Try again
            </AppButton>
          </AppMessageBar>
        </div>
      ) : null}

      {list.isSuccess && items.length === 0 ? (
        <div className={styles.empty}>
          <Text>{mine ? 'Nothing in this stage is assigned to you.' : 'Nothing is waiting in this stage.'}</Text>
        </div>
      ) : null}

      {list.isSuccess && items.length > 0 ? (
        <>
          <div className={styles.scroller}>
            <table className={styles.table}>
              <caption className={styles.caption}>{`Requests in ${list.data.stage.label}`}</caption>
              <thead>
                <tr>
                  <th scope="col" className={styles.th}>
                    Request
                  </th>
                  <th scope="col" className={styles.th}>
                    Submitter
                  </th>
                  <th scope="col" className={styles.th}>
                    Age
                  </th>
                  <th scope="col" className={styles.th}>
                    Assignee
                  </th>
                  <th scope="col" className={styles.th}>
                    What needs attention
                  </th>
                  <th scope="col" className={styles.th}>
                    <span className={styles.hidden}>Action</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => {
                  const busy = assign.isPending && assign.variables?.id === item.id;
                  const name = item.reference ?? item.title;
                  return (
                    <tr key={item.id}>
                      <td className={mergeClasses(styles.td, styles.titleCell)}>
                        <AppLink to={`/submissions/${item.id}/workspace`}>
                          {item.reference ?? 'Not sent yet'} <span className={styles.linkTitle}>{item.title || 'Untitled idea'}</span>
                        </AppLink>
                      </td>
                      <td className={styles.td}>{item.submitterName}</td>
                      <td className={styles.td}>
                        <span title={sinceText(item.stageEnteredAt)}>{ageWords(item.ageDays)}</span>
                      </td>
                      <td className={styles.td}>{item.assignee?.name ?? <span className={styles.muted}>Nobody</span>}</td>
                      <td className={styles.td}>{attentionWords(item.attentionReason, item.stage.id)}</td>
                      <td className={mergeClasses(styles.td, styles.actionCell)}>
                        {item.assignedToMe ? null : (
                          <AppButton variant="secondary" aria-label={`Assign ${name} to me`} disabledFocusable={busy} onClick={busy ? undefined : () => onAssign(item)}>
                            Assign to me
                          </AppButton>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <AppPagination
            label="Queue pages"
            noun="requests"
            pageIndex={pages.pageIndex}
            pageSize={QUEUE_PAGE_SIZE}
            count={items.length}
            total={list.data.total}
            hasNext={list.data.cursor !== undefined}
            loading={list.isFetching && list.isPlaceholderData}
            onPrevious={pages.previous}
            onNext={() => pages.next(list.data.cursor)}
          />
        </>
      ) : null}
    </div>
  );
}

type Note = { kind: 'done'; id: string; text: string; undo?: (() => void) | undefined } | { kind: 'error'; title: string; text: string };

/** "4 need you, 9 wait for others". From the list on screen. */
const countsLine = (needs: number, waits: number): string => `${needs} ${needs === 1 ? 'needs' : 'need'} you, ${waits} ${waits === 1 ? 'waits' : 'wait'} for others`;

/** Requests on screen that changed group or reason, or have left the list. */
const changedUnder = (shown: readonly WorkItem[], latest: readonly WorkItem[]): boolean => {
  const now = new Map(latest.map((i) => [i.id, i]));
  return shown.some((i) => {
    const l = now.get(i.id);
    return l === undefined || l.group !== i.group || JSON.stringify(l.why) !== JSON.stringify(i.why);
  });
};

/** The ids of requests on screen that changed group or reason, or left the list. */
const changedIds = (shown: readonly WorkItem[], latest: readonly WorkItem[]): string[] => {
  const now = new Map(latest.map((i) => [i.id, i]));
  return shown.filter((i) => {
    const l = now.get(i.id);
    return l === undefined || l.group !== i.group || JSON.stringify(l.why) !== JSON.stringify(i.why);
  }).map((i) => i.id);
};

const newIds = (a: readonly WorkItem[], b: readonly WorkItem[]): string[] => {
  const have = new Set(a.map((i) => i.id));
  return b.filter((i) => !have.has(i.id)).map((i) => i.id);
};

/** Rows as they are held, with who has each one now (assigned from the command bar or its own page): that moves nothing. A row that changed in more than that stays as it was, behind the line. */
const withHolder = (shown: readonly WorkItem[], latest: readonly WorkItem[]): WorkItem[] => {
  const now = new Map(latest.map((i) => [i.id, i]));
  return shown.map((i) => {
    const l = now.get(i.id);
    return l === undefined || l.version <= i.version || l.group !== i.group || JSON.stringify(l.why) !== JSON.stringify(i.why) ? i : l;
  });
};

/** Which of this person's rows changed under their own hand: only the assignee. */
const withAssignee = (list: WorkListResponse, id: string, change: Pick<WorkItem, 'assignedToMe'> & { assignee?: WorkItem['assignee']; version: number }): WorkListResponse => ({
  ...list,
  items: list.items.map((i) => {
    if (i.id !== id) return i;
    const { assignee, ...rest } = i;
    void assignee; // replaced below
    return { ...rest, assignedToMe: change.assignedToMe, version: change.version, ...(change.assignee ? { assignee: change.assignee } : {}) };
  }),
});

type Query = ReturnType<typeof useWorkList>;
type Update = (next: WorkListResponse | ((list: WorkListResponse) => WorkListResponse)) => void;

function WorkView({ typeId, mine, query, shown: held, setShown, selected, onOpened, onSelect }: { typeId: string; mine: boolean; query: Query; shown: WorkListResponse; setShown: Update; selected: string | undefined; onOpened: (id: string) => void; onSelect: (id: string) => void }) {
  const styles = useStyles();
  const qc = useQueryClient();
  const me = useMe();
  const desk = useMediaQuery(mediaQuery.desk);
  const assign = useWorkAssign();
  // `shown` is the list as the reader sees it (kept by the page). A newer one waits behind "N new. Show them."; the person's own step is applied to both.
  const latest = query.data ?? held;
  const shown = useMemo(() => ({ ...held, items: withHolder(held.items, latest.items) }), [held, latest]);
  const addedIds = useMemo(() => newIds(shown.items, latest.items), [shown.items, latest.items]);
  const changed = changedUnder(shown.items, latest.items);
  const [note, setNote] = useState<Note | null>(null);
  const [refocus, setRefocus] = useState(0);
  const navigate = useNavigate();
  const go = useTravel();
  const own = useOwnAction();
  // Moment 1: only one element may carry the request's name at a time, the one the person pressed.
  const [from, setFrom] = useState<'row' | 'preview'>('row');
  const open = (id: string, href: string, where: 'row' | 'preview'): void => {
    flushSync(() => setFrom(where));
    onOpened(id);
    go(id, () => navigate(href));
  };
  // Moment 2: a row moves only for this person's own step. A step really done is recorded where the server answered (hooks/stepRecord),
  // with the version it left the request at; on return, a change that is only such requests, each now at exactly that version, is
  // shown with the row sliding and nothing said. No step done, or another version: somebody else's change, and it waits behind
  // "The list has changed."
  const ids = useMemo(() => (changed ? changedIds(shown.items, latest.items) : []), [changed, shown.items, latest.items]);
  const newest = new Map(latest.items.map((i) => [i.id, i]));
  const mineAll = (list: string[]): boolean =>
    list.every((id) => {
      const at = stepVersionOf(id);
      const now = newest.get(id);
      // A request the step took off the list has no version to read: the step is what is on record, and it is taken as the reason.
      return at !== undefined && (now === undefined || now.version === at);
    });
  // A request the step brought back (an undo) counts the same: it arrives with the version the step left it at.
  const ownStep = ids.length + addedIds.length > 0 && mineAll(ids) && mineAll(addedIds);
  const added = ownStep ? 0 : addedIds.length;
  const applied = useRef<WorkListResponse | null>(null);
  useEffect(() => {
    if (!ownStep || applied.current === latest) return;
    applied.current = latest;
    // Out of the effect: the move measures the rows, changes the list, and measures again, which needs the change drawn at once.
    queueMicrotask(() =>
      own(() => {
        [...ids, ...addedIds].forEach((id) => takeStep(id));
        setShown(latest);
      }),
    );
  }, [ownStep, latest, own, setShown, ids, addedIds]);
  const groups = groupsOf(shown.items);
  // The one selection comes from the page (useQueueSelection); the row it names is shown, the first row when it is not on this list.
  const picked = shown.items.find((i) => i.id === selected) ?? groups.needsYou[0] ?? groups.waiting[0];

  useEffect(() => {
    if (refocus > 0) document.getElementById('queue-assign')?.focus();
  }, [refocus]);

  const patchBoth = (id: string, change: Parameters<typeof withAssignee>[2]): void => {
    setShown((s) => withAssignee(s, id, change));
    qc.setQueryData<WorkListResponse>(WORK_KEY(typeId, mine), (old) => (old ? withAssignee(old, id, change) : old));
  };

  const onAssign = (item: WorkItem): void => {
    const name = item.reference ?? item.title;
    const oid = me.data?.oid;
    if (!oid) return;
    setNote(null);
    const before = item.assignee;
    assign.mutate(
      { id: item.id, oid, expectedVersion: item.version },
      {
        onSuccess: (res) => {
          patchBoth(item.id, { assignedToMe: true, version: res.version, ...(res.assignee ? { assignee: res.assignee } : {}) });
          const undo = before?.oid !== undefined || before === undefined ? () => onUndo(item, res.version, before) : undefined;
          setNote({ kind: 'done', id: item.id, text: before ? `Taken over from ${before.name}.` : 'Assigned to you.', undo });
        },
        onError: async (error) => {
          const conflict = toApiFailure(error).status === 409;
          setNote({ kind: 'error', title: `${name} was not assigned to you.`, text: conflict ? 'You did not get it. Somebody changed it first.' : 'Nothing changed. Try again in a moment.' });
          if (conflict) {
            try {
              setShown(await qc.fetchQuery({ queryKey: WORK_KEY(typeId, mine), queryFn: () => queueService.work(typeId, mine), staleTime: 0 }));
            } catch {
              // The notice above already says nothing changed; the failed re-read notice appears with the list.
            }
          }
        },
      },
    );
  };

  const onUndo = (item: WorkItem, version: number, before: WorkItem['assignee']): void => {
    assign.mutate(
      { id: item.id, oid: before?.oid ?? null, ...(before ? { name: before.name } : {}), expectedVersion: version },
      {
        onSuccess: (res) => {
          patchBoth(item.id, { assignedToMe: before?.oid !== undefined && before.oid === me.data?.oid, version: res.version, ...(before ? { assignee: before } : {}) });
          setNote(null);
          setRefocus((n) => n + 1);
        },
        onError: () => setNote({ kind: 'error', title: `${item.reference ?? item.title} could not be put back.`, text: 'Nothing changed. Open the request to change who has it.' }),
      },
    );
  };

  const newItems = added > 0 || (changed && !ownStep) ? { count: added, changed, onShow: () => {
      focusAfterShow([...addedIds, ...ids]);
      setShown(latest);
    } } : undefined;
  // A row that has gone stale still opens where the request is now: the step is read from the newest list, and from the row only when the request has left it.
  const fresh = new Map(latest.items.map((i) => [i.id, i]));
  const hrefOfItem = (i: WorkItem): string => nextStep(fresh.get(i.id) ?? { ...i, why: { kind: 'assessment' } }).href;
  const hrefFor = (r: WorkRow): string => hrefOfItem(r.item);
  const common = {
    groups: workGroups(shown.items, new Date(), mine),
    hrefFor,
    truncated: shown.truncated === true,
    newItems,
    wrapRow: (row: ReactElement<Record<string, unknown>>, r: WorkRow) => <AppMovingRow id={r.id}>{row}</AppMovingRow>,
    wrapTitle: (title: ReactElement<{ className?: string | undefined }>, r: WorkRow) => (from === 'row' ? <AppTravelTitle id={r.id}>{title}</AppTravelTitle> : title),
    open: (r: WorkRow, href: string) => open(r.id, href, 'row'),
  };
  const busy = assign.isPending;
  const reRead = query.isError && query.data !== undefined ? [{ what: 'the queue', query }] : [];

  if (shown.items.length === 0 && added === 0 && !changed) {
    return (
      <div className={styles.page}>
        <ReReadNotice failed={reRead} />
        <Text>{mine ? 'Nothing assigned to you is waiting.' : 'Nothing is waiting. New requests that need you appear here.'}</Text>
      </div>
    );
  }

  const errorNote = note?.kind === 'error' ? note : null;
  const alertBox = errorNote ? (
    <div role="alert">
      <AppMessageBar intent="error" title={errorNote.title}>
        {errorNote.text}
      </AppMessageBar>
    </div>
  ) : null;

  if (!desk) {
    return (
      <>
        <ReReadNotice failed={reRead} />
        <AppQueueBlocks {...common} />
      </>
    );
  }
  return (
    <AppReviewDesk
      fill
      split={3}
      requestHeading="Requests"
      startHeadingUnseen
      requestBody={
        <div className={styles.listSide}>
          <ReReadNotice failed={reRead} />
          {alertBox}
          <AppQueueBoard {...common} selectedId={picked?.id} onSelect={(r) => onSelect(r.id)} />
        </div>
      }
      workHeading="Preview"
      workHeadingUnseen
      workBody={picked ? <QueuePreviewBody key={picked.id} item={picked} hideAssignee={note?.kind === 'done' && note.id === picked.id} wrapTitle={from === 'preview' ? (t) => <AppTravelTitle id={picked.id}>{t}</AppTravelTitle> : undefined} /> : null}
      signOff={
        picked ? (
          <QueuePreviewDock
            item={picked}
            href={hrefOfItem(picked)}
            busy={busy}
            onAssign={() => onAssign(picked)}
            onOpen={(href) => open(picked.id, href, 'preview')}
            done={note?.kind === 'done' && note.id === picked.id ? { text: note.text, undo: note.undo } : undefined}
          />
        ) : null
      }
    />
  );
}

export function Queue() {
  const styles = useStyles();
  usePageTitle('Work queue');
  const [params, setParams] = useSearchParams();
  const types = useTypes();
  const queueTypes = (types.data ?? []).filter((t) => t.publishedVersion !== null);
  const typeId = queueTypes.find((t) => t.id === params.get('type'))?.id ?? queueTypes[0]?.id;
  const type = queueTypes.find((t) => t.id === typeId);
  const mine = params.get('mine') === '1';
  const desk = useMediaQuery(mediaQuery.desk);
  const work = useWorkList(typeId, mine);
  const missing = work.isError && toApiFailure(work.error).status === 404;
  const choose = (change: Record<string, string | null>): void => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(change)) {
      if (v === null) next.delete(k);
      else next.set(k, v);
    }
    if ('sel' in change) selection.select(change.sel ?? undefined);
    setParams(next, { replace: true });
  };

  const loading = types.isPending || (typeId !== undefined && work.isPending);
  const failed = (types.isError && types.data === undefined) || (work.isError && !missing && work.data === undefined);
  const retry = (): void => {
    if (types.isError) void types.refetch();
    if (work.isError) void work.refetch();
  };
  // The list the reader sees stays until they ask for a newer one: it is kept here, by type and by "only mine".
  const key = `${typeId ?? ''}:${mine}`;
  const [kept, setKept] = useState<{ key: string; list: WorkListResponse } | undefined>();
  if (work.data && !missing && (kept === undefined || kept.key !== key)) setKept({ key, list: work.data });
  const shown = kept?.key === key ? kept.list : undefined;
  // One selection for the page, worked out here: the arrival from a request, the person's choice, the next row, and focus (components/queue).
  const rowIds = shown ? [...groupsOf(shown.items).needsYou, ...groupsOf(shown.items).waiting].map((i) => i.id) : [];
  const selection = useQueueSelection('/', rowIds, shown !== undefined, params.get('sel') ?? undefined, key);
  const setShown: Update = (next) => setKept((k) => (k && k.key === key ? { key, list: typeof next === 'function' ? next(k.list) : next } : k));
  const counts = shown ? groupsOf(shown.items) : undefined;
  const line = counts && shown && shown.items.length > 0 ? countsLine(counts.needsYou.length, counts.waiting.length) : undefined;

  return (
    <div className={mergeClasses(styles.page, !missing && desk && styles.pageDesk)}>
      <div className={styles.top}>
        <AppPageTitle title="Work queue" stay={false} line={line} />
        <AppButton variant={mine ? 'secondary' : 'ghost'} {...(mine ? { icon: <Checkmark16Regular aria-hidden /> } : {})} aria-pressed={mine} onClick={() => choose({ mine: mine ? null : '1' })}>
          {missing ? 'Assigned to me' : 'Only mine'}
        </AppButton>
      </div>

      {queueTypes.length > 1 ? (
        <nav aria-label="Request types">
          <ul className={styles.nav}>
            {queueTypes.map((t) => (
              <li key={t.id}>
                <AppButton variant="secondary" className={t.id === typeId ? styles.stageCurrent : styles.stage} aria-current={t.id === typeId ? 'true' : undefined} onClick={() => choose({ type: t.id, stage: null, sel: null })}>
                  {t.label}
                </AppButton>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}

      {loading && !failed && shown === undefined ? <Spinner size="tiny" label="Loading the queue…" labelPosition="after" /> : null}
      {failed ? (
        <div role="alert">
          <AppMessageBar intent="error" title="We could not load the queue.">
            Check your connection. Nothing you did was lost.{' '}
            <AppButton variant="secondary" onClick={retry}>
              Try again
            </AppButton>
          </AppMessageBar>
        </div>
      ) : null}

      {missing ? <StageList typeId={typeId} publishedVersion={type?.publishedVersion ?? undefined} mine={mine} /> : null}
      {!missing && shown && typeId ? <WorkView key={key} typeId={typeId} mine={mine} query={work} shown={shown} setShown={setShown} selected={selection.selectedId} onOpened={selection.opened} onSelect={(id) => (selection.selectedId === id ? undefined : choose({ sel: id }))} /> : null}
      {!missing && !loading && !failed && typeId === undefined ? <Text>Nothing is waiting. New requests that need you appear here.</Text> : null}
    </div>
  );
}
