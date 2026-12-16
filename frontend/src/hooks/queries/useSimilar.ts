/**
 * Data hooks for the "Similar requests" panels. The list is read only when `enabled` (the caller says the person may
 * see it: never a requester). A 403 is not retried and the panel shows nothing. "Not similar" and its undo change
 * what the list holds, so the list is read again afterwards.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { similarService } from '../../services/similarService.ts';

export const SIMILAR_KEY = (id: string, domain?: string) => ['similar', id, domain ?? ''] as const;

export function useSimilar(id: string, domain: string | undefined, enabled = true) {
  return useQuery({
    queryKey: SIMILAR_KEY(id, domain),
    queryFn: () => similarService.list(id, domain),
    enabled: enabled && id !== '',
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
  });
}

export function useNotSimilar(id: string, domain: string | undefined) {
  const qc = useQueryClient();
  const reread = () => qc.invalidateQueries({ queryKey: SIMILAR_KEY(id, domain) });
  const hide = useMutation({ mutationFn: (otherId: string) => similarService.notSimilar(id, otherId, domain), onSuccess: reread });
  const undo = useMutation({ mutationFn: (otherId: string) => similarService.undo(id, otherId, domain), onSuccess: reread });
  return { hide, undo };
}
