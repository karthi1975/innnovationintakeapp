import { useQuery } from '@tanstack/react-query';
import { meService } from '../../services/meService.ts';
import { toApiFailure } from '../../services/submissionService.ts';

export const ME_QUERY_KEY = ['me'] as const;

export function useMe() {
  return useQuery({ queryKey: ME_QUERY_KEY, queryFn: meService.get, staleTime: 5 * 60_000 });
}

/**
 * Who the person is could not be read, so a page must not be shown: there is no earlier answer to go on, or the server refused (401, 403: access
 * was lost). One failed RE-read (a cut connection, a 503) with an earlier good answer is not this: the page stays and what is typed is kept.
 */
export function meUnreadable(me: { isError: boolean; data: unknown; error: unknown }): boolean {
  if (!me.isError) return false;
  const status = toApiFailure(me.error).status;
  return me.data === undefined || status === 401 || status === 403;
}

/** The roles that open the staff screens (the queue and the workspace). The server decides again on every call. */
export const STAFF_ROLES: readonly string[] = ['ba', 'admin'];
export const isStaff = (roles: readonly string[]): boolean => roles.some((r) => STAFF_ROLES.includes(r));

/** The role that opens the definition editor and the request-type catalog. The server decides again on every call. */
export const isAdmin = (roles: readonly string[]): boolean => roles.includes('admin');
