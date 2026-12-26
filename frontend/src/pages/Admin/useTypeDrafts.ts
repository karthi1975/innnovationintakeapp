/**
 * What the list says about each open draft: who last changed it and how many changes it holds. One read of the draft per type that has
 * unpublished changes, then one of its changes against the published version (read again when the draft's revision moves).
 */
import type { AdminTypeSummary } from '@intake/shared/api/admin';
import { useQueries } from '@tanstack/react-query';
import { ADMIN_DIFF_KEY, ADMIN_DRAFT_KEY } from '../../hooks/queries/useAdmin.ts';
import { adminService } from '../../services/adminService.ts';

export function useTypeDrafts(items: readonly AdminTypeSummary[]): (id: string) => { by: string | undefined; changes: number | undefined } {
  const open = items.filter((t) => t.hasUnpublishedChanges);
  const drafts = useQueries({ queries: open.map((t) => ({ queryKey: ADMIN_DRAFT_KEY(t.id), queryFn: () => adminService.getDraft(t.id), staleTime: 10_000 })) });
  const revisionOf = (id: string): number | undefined => drafts.find((d) => d.data?.typeId === id)?.data?.draft?.revision;
  const diffs = useQueries({
    queries: open.map((t) => ({
      queryKey: ADMIN_DIFF_KEY(t.id, revisionOf(t.id)),
      queryFn: () => adminService.diff(t.id),
      enabled: revisionOf(t.id) !== undefined,
      staleTime: Infinity,
    })),
  });
  return (id) => {
    const i = open.findIndex((t) => t.id === id);
    if (i < 0) return { by: undefined, changes: undefined };
    return { by: drafts[i]?.data?.draft?.updatedBy, changes: diffs[i]?.data?.diff.entries.length };
  };
}
