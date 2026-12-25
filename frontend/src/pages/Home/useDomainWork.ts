import { useQueries } from '@tanstack/react-query';
import { DOMAIN_QUEUE_KEY, DOMAIN_QUEUE_PAGE_SIZE } from '../../hooks/queries/useDomains.ts';
import { useMe } from '../../hooks/queries/useMe.ts';
import { useTypes } from '../../hooks/queries/useTypes.ts';
import { domainService } from '../../services/domainService.ts';
import type { DomainWork } from './WaitingForYou.tsx';

/**
 * The waiting count per IT domain the person reviews, over the published request types, from the same queue reads (and
 * cache keys) the Domain queue page uses. Nothing is read for a person with no domain.
 */
export function useDomainWork(): DomainWork {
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
