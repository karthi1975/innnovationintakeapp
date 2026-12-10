import { useQuery } from '@tanstack/react-query';
import { meService } from '../../services/meService.ts';

export const ME_QUERY_KEY = ['me'] as const;

export function useMe() {
  return useQuery({ queryKey: ME_QUERY_KEY, queryFn: meService.get, staleTime: 5 * 60_000 });
}

/** The roles that open the staff screens (the queue and the workspace). The server decides again on every call. */
export const STAFF_ROLES: readonly string[] = ['ba', 'admin'];
export const isStaff = (roles: readonly string[]): boolean => roles.some((r) => STAFF_ROLES.includes(r));

/** The role that opens the definition editor and the request-type catalog. The server decides again on every call. */
export const isAdmin = (roles: readonly string[]): boolean => roles.includes('admin');
