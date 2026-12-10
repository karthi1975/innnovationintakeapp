import { useQuery } from '@tanstack/react-query';
import { typesService } from '../../services/typesService.ts';

export const TYPES_QUERY_KEY = ['types'] as const;
export const DEFINITION_QUERY_KEY = (typeId: string, version: number | undefined) => ['definition', typeId, version ?? 'none'] as const;

/** The request-type catalog (`GET /api/types`). */
export function useTypes() {
  return useQuery({ queryKey: TYPES_QUERY_KEY, queryFn: typesService.list, staleTime: 60_000 });
}

/** The definition a request is answered against: its pinned version. It does not change for a given version. */
export function useDefinition(typeId: string | undefined, version: number | undefined) {
  return useQuery({
    queryKey: DEFINITION_QUERY_KEY(typeId ?? '', version),
    queryFn: () => typesService.getDefinition(typeId ?? '', version ?? 0),
    enabled: typeId !== undefined && typeId !== '' && version !== undefined,
    staleTime: Infinity,
  });
}
