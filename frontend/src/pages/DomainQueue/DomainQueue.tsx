/**
 * DomainQueue (`/domains`, for IT domain reviewers): the requests routed to the signed-in reviewer's domain(s).
 * One request type, one domain and one status at a time, 25 to a page from the server (D-52), oldest first. Each
 * row says why the domain was asked (D-48) and who has it; "Assign to me" works on the row and never locks the
 * review (D-45).
 *
 * HCI: Perceptibility (counts per status, why each request is here), Constraints (the end of the list says so),
 * Learned helplessness (loading, empty and error each in words, with Try again), Tolerance (a failed assignment
 * says nothing changed).
 */
import { Spinner, Text, makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import type { DomainQueueItem, ReviewStatus } from '@intake/shared/api/review';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { AppBadge, AppButton, AppLink, AppMessageBar, AppPagination } from '../../components/common/index.ts';
import { border, pad, radius } from '../../components/common/styles.ts';
import { usePageTitle } from '../../components/layout/usePageTitle.ts';
import { REVIEW_STATUS } from '../../components/signoff/index.ts';
import { DOMAIN_QUEUE_PAGE_SIZE, useAssignFromQueue, useDomainQueue } from '../../hooks/queries/useDomains.ts';
import { useMe } from '../../hooks/queries/useMe.ts';
import { useTypes } from '../../hooks/queries/useTypes.ts';
import { useCursorPages } from '../../hooks/useCursorPages.ts';
import { toApiFailure } from '../../services/submissionService.ts';
import { brand } from '../../theme/colors.ts';
import { border as edge } from '../../theme/semantic.ts';
import { density, textStyle, visuallyHidden } from '../../theme/density.ts';

const STATUSES: readonly { id: ReviewStatus; label: string }[] = [
  { id: 'awaiting', label: 'Waiting for review' },
  { id: 'signedOff', label: 'Signed off' },
  { id: 'needsReReview', label: 'Needs another look' },
];

const useStyles = makeStyles({
  page: { display: 'flex', flexDirection: 'column', rowGap: density.gap.section },
  title: { ...textStyle.pageTitle },
  nav: { display: 'flex', flexWrap: 'wrap', columnGap: density.gap.inline, rowGap: density.gap.tight, margin: 0, padding: 0, listStyleType: 'none' },
  current: { fontWeight: tokens.fontWeightSemibold, ...border(brand.red), backgroundColor: brand.white },
  count: { color: 'inherit', marginLeft: density.gap.tight },
  linkTitle: { display: 'block', color: brand.bodyText, fontWeight: tokens.fontWeightRegular, textDecorationLine: 'none' },
  scroller: { overflowX: 'auto', ...border(brand.saltFlat), ...radius(tokens.borderRadiusMedium), backgroundColor: brand.white },
  table: { width: '100%', borderCollapse: 'collapse', ...textStyle.body },
  caption: { ...visuallyHidden },
  th: { textAlign: 'left', ...textStyle.small, fontWeight: tokens.fontWeightSemibold, color: brand.slateGray, ...pad(density.pad.rowV, density.pad.rowH), borderBottomWidth: tokens.strokeWidthThin, borderBottomStyle: 'solid', borderBottomColor: brand.saltFlat, whiteSpace: 'nowrap' },
  td: { ...pad(density.gap.tight, density.pad.rowH), boxSizing: 'border-box', borderBottomWidth: tokens.strokeWidthThin, borderBottomStyle: 'solid', borderBottomColor: brand.saltFlat, verticalAlign: 'middle' },
  titleCell: { fontWeight: tokens.fontWeightSemibold, minWidth: density.width.term },
  reasonCell: { maxWidth: density.width.measure, overflowWrap: 'anywhere' },
  muted: { color: brand.slateGray },
  actionCell: { textAlign: 'right', whiteSpace: 'nowrap' },
  hidden: { ...visuallyHidden },
  empty: { ...border(edge.quiet), ...radius(tokens.borderRadiusLarge), ...pad(density.pad.cardV, density.pad.cardH), backgroundColor: brand.white },
});

/** "security" to "Security", "projectManagement" to "Project Management" (the server's label replaces it once loaded). */
export const humanize = (id: string): string => id.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());

const plural = (n: number, unit: string): string => `${n} ${unit}${n === 1 ? '' : 's'}`;
const ageWords = (days: number): string => (days <= 0 ? 'Today' : days < 14 ? plural(days, 'day') : days < 60 ? plural(Math.floor(days / 7), 'week') : plural(Math.floor(days / 30.44), 'month'));

export function DomainQueue() {
  const styles = useStyles();
  usePageTitle('Domain queue');
  const [params, setParams] = useSearchParams();
  const me = useMe();
  const types = useTypes();
  const domains = me.data?.domains ?? [];
  const domain = domains.find((d) => d === params.get('domain')) ?? domains[0];
  const queueTypes = (types.data ?? []).filter((t) => t.publishedVersion !== null);
  const typeId = queueTypes.find((t) => t.id === params.get('type'))?.id ?? queueTypes[0]?.id;
  const status = STATUSES.find((s) => s.id === params.get('status'))?.id ?? 'awaiting';
  const pages = useCursorPages();
  const list = useDomainQueue(typeId, domain, status, pages.cursor);
  const assign = useAssignFromQueue(typeId ?? '', domain ?? '');
  const [note, setNote] = useState<{ kind: 'ok' | 'error'; title: string; text: string } | null>(null);
  const labelOf = (id: string): string => (list.data && list.data.domain.id === id ? list.data.domain.label : humanize(id));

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

  const onAssign = (item: DomainQueueItem): void => {
    const name = item.reference ?? item.title;
    const oid = me.data?.oid;
    if (!oid) return;
    setNote(null);
    assign.mutate(
      { id: item.id, oid, version: item.version },
      {
        onSuccess: () => setNote({ kind: 'ok', title: `${name} assigned to you. Anyone in ${labelOf(item.domain)} can still sign off.`, text: '' }),
        onError: (error) =>
          setNote({
            kind: 'error',
            title: `${name} was not assigned to you.`,
            text: toApiFailure(error).status === 409 ? 'Nothing changed. It changed while you were looking, so the list was read again.' : 'Nothing changed. Try again in a moment.',
          }),
      },
    );
  };

  const loadingFirst = me.isPending || types.isPending || (domain !== undefined && typeId !== undefined && list.isPending);
  const failed = me.isError || types.isError || list.isError;
  const items = list.data?.items ?? [];

  return (
    <div className={styles.page}>
      <Text as="h1" className={styles.title}>
        {domain ? `${labelOf(domain)} review queue` : 'Domain queue'}
      </Text>

      {domains.length > 1 ? (
        <nav aria-label="IT domains">
          <ul className={styles.nav}>
            {domains.map((d) => (
              <li key={d}>
                <AppButton variant="secondary" className={d === domain ? styles.current : undefined} aria-current={d === domain ? 'true' : undefined} onClick={() => choose({ domain: d, status: null })}>
                  {labelOf(d)}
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

      <nav aria-label="Review status">
        <ul className={styles.nav}>
          {STATUSES.map((s) => (
            <li key={s.id}>
              <AppButton variant="secondary" className={s.id === status ? styles.current : undefined} aria-current={s.id === status ? 'true' : undefined} onClick={() => choose({ status: s.id })}>
                {s.label}
                {list.data ? <span className={styles.count}>{list.data.counts[s.id]}</span> : null}
              </AppButton>
            </li>
          ))}
        </ul>
      </nav>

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
            <AppButton variant="secondary" onClick={() => void list.refetch()}>
              Try again
            </AppButton>
          </AppMessageBar>
        </div>
      ) : null}

      {!me.isPending && domains.length === 0 ? (
        <div className={styles.empty}>
          <Text>You do not review for any IT domain.</Text>
        </div>
      ) : null}

      {list.isSuccess && items.length === 0 ? (
        <div className={styles.empty}>
          <Text>{`Nothing is ${status === 'awaiting' ? 'waiting for review' : status === 'signedOff' ? 'signed off' : 'waiting for another look'} here.`}</Text>
        </div>
      ) : null}

      {list.isSuccess && items.length > 0 ? (
        <>
          <div className={styles.scroller}>
            <table className={styles.table}>
              <caption className={styles.caption}>{`Requests routed to ${list.data.domain.label}: ${STATUSES.find((s) => s.id === status)?.label ?? ''}`}</caption>
              <thead>
                <tr>
                  <th scope="col" className={styles.th}>Request</th>
                  <th scope="col" className={styles.th}>Submitter</th>
                  <th scope="col" className={styles.th}>Waiting</th>
                  <th scope="col" className={styles.th}>Why it is here</th>
                  <th scope="col" className={styles.th}>Status</th>
                  <th scope="col" className={styles.th}>Assigned to</th>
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
                        <AppLink to={`/submissions/${item.id}/domains/${item.domain}`}>
                          {item.reference ?? 'Not sent yet'} <span className={styles.linkTitle}>{item.title || 'Untitled idea'}</span>
                        </AppLink>
                      </td>
                      <td className={styles.td}>{item.submitterName}</td>
                      <td className={styles.td}>{ageWords(item.ageDays)}</td>
                      <td className={mergeClasses(styles.td, styles.reasonCell)}>{item.routedReason || <span className={styles.muted}>No reason recorded</span>}</td>
                      <td className={styles.td}>
                        <AppBadge variant={REVIEW_STATUS[item.reviewStatus].variant}>{REVIEW_STATUS[item.reviewStatus].word}</AppBadge>
                      </td>
                      <td className={styles.td}>{item.assignedToMe ? 'You' : (item.assignee?.name ?? <span className={styles.muted}>Nobody</span>)}</td>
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
            label="Domain queue pages"
            noun="requests"
            pageIndex={pages.pageIndex}
            pageSize={DOMAIN_QUEUE_PAGE_SIZE}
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
