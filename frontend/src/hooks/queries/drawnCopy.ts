/**
 * A page takes what it writes from (its starting version, its starting answers) from the first copy it draws, so a copy cached by an EARLIER visit
 * must not be drawn while a read made since the page opened is really under way (or has failed): the page waits for that read. But once this page
 * has drawn a copy for a key it never hides it again: a read that starts later (a paused one resuming when the connection returns) would unmount the
 * form and lose what the person typed. The version it holds is then the old one, so the server's 409 and the page's honest "changed" follow.
 */
import { useQueryClient, type QueryKey, type UseQueryResult } from '@tanstack/react-query';
import { useState } from 'react';

export function useUndrawnCopyHidden<T extends UseQueryResult<unknown>>(key: QueryKey, query: T): T {
  const qc = useQueryClient();
  const k = JSON.stringify(key);
  const [opened, setOpened] = useState(() => ({ k, at: qc.getQueryState(key)?.dataUpdatedAt }));
  const [drawn, setDrawn] = useState<string | undefined>();
  // A key that changes on a later render (a domain that becomes known) starts again: what was cached for it before this render is the old copy.
  const cachedAtOpen = opened.k === k ? opened.at : qc.getQueryState(key)?.dataUpdatedAt;
  if (opened.k !== k) setOpened({ k, at: cachedAtOpen });
  const old = cachedAtOpen !== undefined && query.dataUpdatedAt === cachedAtOpen && drawn !== k;
  if (old && query.isFetching) return { ...query, data: undefined, isPending: true, isSuccess: false, isError: false, status: 'pending' } as unknown as T;
  // The read made since the page opened failed: the copy cached before is still not shown.
  if (old && query.isError) return { ...query, data: undefined } as unknown as T;
  if (query.data !== undefined && drawn !== k) setDrawn(k);
  return query;
}
