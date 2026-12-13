/**
 * Approved sponsors: the picker's list (any signed-in person) and the admin screen's reads and writes.
 * A write that changes the list refreshes both the admin list and the picker's list.
 */
import type { CreateSponsorRequest, PutIntakeContactRequest, SponsorListDto, UpdateSponsorRequest } from '@intake/shared/api/sponsors';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { sponsorService } from '../../services/sponsorService.ts';

export const SPONSORS_QUERY_KEY = ['sponsors'] as const;
export const ADMIN_SPONSORS_QUERY_KEY = ['admin', 'sponsors'] as const;
export const SPONSOR_HISTORY_QUERY_KEY = (sponsorId: string) => ['admin', 'sponsors', sponsorId, 'history'] as const;
export const SPONSORS_STALE_MS = 5 * 60_000;

/** The approved list for the picker. `source` lets a test or a page supply the list; the default is the API. */
export function useApprovedSponsors(source: { list(): Promise<SponsorListDto> } = sponsorService, enabled = true) {
  return useQuery<SponsorListDto>({ queryKey: SPONSORS_QUERY_KEY, queryFn: () => source.list(), staleTime: SPONSORS_STALE_MS, enabled });
}

export function useAdminSponsors() {
  return useQuery({ queryKey: ADMIN_SPONSORS_QUERY_KEY, queryFn: sponsorService.adminList, staleTime: 0, refetchOnMount: 'always' });
}

export function useSponsorHistory(sponsorId: string | undefined) {
  return useQuery({
    queryKey: SPONSOR_HISTORY_QUERY_KEY(sponsorId ?? ''),
    queryFn: () => sponsorService.history(sponsorId ?? ''),
    enabled: sponsorId !== undefined && sponsorId !== '',
    staleTime: 0,
  });
}

function useRefreshSponsors() {
  const qc = useQueryClient();
  return async (): Promise<void> => {
    await Promise.all([qc.invalidateQueries({ queryKey: ADMIN_SPONSORS_QUERY_KEY }), qc.invalidateQueries({ queryKey: SPONSORS_QUERY_KEY })]);
  };
}

export function useCreateSponsor() {
  const refresh = useRefreshSponsors();
  return useMutation({ mutationFn: (body: CreateSponsorRequest) => sponsorService.create(body), onSuccess: refresh });
}

export function useUpdateSponsor() {
  const refresh = useRefreshSponsors();
  return useMutation({ mutationFn: ({ sponsorId, body }: { sponsorId: string; body: UpdateSponsorRequest }) => sponsorService.update(sponsorId, body), onSuccess: refresh });
}

export function usePutIntakeContact() {
  const refresh = useRefreshSponsors();
  return useMutation({ mutationFn: (body: PutIntakeContactRequest) => sponsorService.putIntakeContact(body), onSuccess: refresh });
}
