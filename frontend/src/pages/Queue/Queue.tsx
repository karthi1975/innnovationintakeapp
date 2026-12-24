/**
 * Queue (`/`, for the intake team): the analyst's home. One request type and one stage at a time, 25 to a
 * page from the server (D-52), oldest first. Each row says what it is, how old it is, who has it and what
 * it needs; "Assign to me" works on the row without leaving the list, and never locks the request (D-45).
 *
 * HCI: Perceptibility (counts per stage, where you are in the list), Flexibility (an expert's list with one
 * action per row, every control a real button or link), Constraints (an end of the list says so),
 * Learned helplessness (loading, empty and error each in words, with Try again), Tolerance (a failed
 * assignment puts the row back and says nothing changed).
 */
import { Spinner, Text, makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import type { QueueItem } from '@intake/shared/api/workspace';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { AppButton, AppLink, AppMessageBar, AppPagination } from '../../components/common/index.ts';
import { border, pad, radius } from '../../components/common/styles.ts';
import { usePageTitle } from '../../components/layout/usePageTitle.ts';
import { QUEUE_PAGE_SIZE, useAssignToMe, useQueuePage, useStageCounts, useStaffDefinition } from '../../hooks/queries/useQueues.ts';
import { useTypes } from '../../hooks/queries/useTypes.ts';
import { useCursorPages } from '../../hooks/useCursorPages.ts';
import { toApiFailure } from '../../services/submissionService.ts';
import { brand } from '../../theme/colors.ts';
import { border as edge } from '../../theme/semantic.ts';
import { density, textStyle, visuallyHidden } from '../../theme/density.ts';

const useStyles = makeStyles({
  page: { display: 'flex', flexDirection: 'column', rowGap: density.gap.section },
  top: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: density.gap.section, rowGap: density.gap.tight },
  title: { ...textStyle.pageTitle },
  nav: { display: 'flex', flexWrap: 'wrap', columnGap: density.gap.inline, rowGap: density.gap.tight, margin: 0, padding: 0, listStyleType: 'none' },
  stage: { fontWeight: tokens.fontWeightRegular },
  stageCurrent: { fontWeight: tokens.fontWeightSemibold, ...border(brand.red), backgroundColor: brand.white },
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
  return Number.isNaN(at.getTime()) ? '' : `In this stage since ${at.toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric' })}`;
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

export function Queue() {
  const styles = useStyles();
  usePageTitle('Work queue');
  const [params, setParams] = useSearchParams();
  const types = useTypes();
  const queueTypes = (types.data ?? []).filter((t) => t.publishedVersion !== null);
  const typeId = queueTypes.find((t) => t.id === params.get('type'))?.id ?? queueTypes[0]?.id;
  const type = queueTypes.find((t) => t.id === typeId);
  const definition = useStaffDefinition(typeId, type?.publishedVersion ?? undefined);
  const stages = (definition.data?.workflow.stages ?? []).filter((s) => s.queue);
  const stageId = stages.find((s) => s.id === params.get('stage'))?.id ?? stages[0]?.id;
  const mine = params.get('mine') === '1';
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
          text: toApiFailure(error).status === 409 ? 'Nothing changed. It changed while you were looking, so the list was read again.' : 'Nothing changed. Try again in a moment.',
        }),
    });
  };

  const loadingFirst = types.isPending || (typeId !== undefined && definition.isPending) || (stageId !== undefined && list.isPending);
  const failed = types.isError || definition.isError || list.isError;
  const retry = (): void => {
    if (types.isError) void types.refetch();
    if (definition.isError) void definition.refetch();
    if (list.isError) void list.refetch();
  };
  const items = list.data?.items ?? [];

  return (
    <div className={styles.page}>
      <div className={styles.top}>
        <Text as="h1" className={styles.title}>
          Work queue
        </Text>
        <AppButton variant="secondary" aria-pressed={mine} onClick={() => choose({ mine: mine ? null : '1' })}>
          Assigned to me
        </AppButton>
      </div>

      {queueTypes.length > 1 ? (
        <nav aria-label="Request types">
          <ul className={styles.nav}>
            {queueTypes.map((t) => (
              <li key={t.id}>
                <AppButton variant="secondary" className={t.id === typeId ? styles.stageCurrent : styles.stage} aria-current={t.id === typeId ? 'true' : undefined} onClick={() => choose({ type: t.id, stage: null })}>
                  {t.label}
                </AppButton>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}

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
