/**
 * The admin screens' data: the catalog, one type's draft, the diff against the published version, the
 * server's checks, publish, discard and the version history. Edits are not here: the editor sends them one by
 * one with `useDraftEditor`, because each one needs the revision the last one returned.
 */
import type { AdminLintResponse, CreateTypeRequest, ExplainRequest, PublishRequest } from '@intake/shared/api/admin';
import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { adminService } from '../../services/adminService.ts';
import { TYPES_QUERY_KEY } from './useTypes.ts';

export const ADMIN_TYPES_KEY = ['admin', 'types'] as const;
export const ADMIN_DRAFT_KEY = (typeId: string) => ['admin', 'draft', typeId] as const;
export const ADMIN_DIFF_KEY = (typeId: string, revision: number | undefined) => ['admin', 'diff', typeId, revision ?? 'none'] as const;
export const ADMIN_VERSIONS_KEY = (typeId: string) => ['admin', 'versions', typeId] as const;
export const ADMIN_VERSION_KEY = (typeId: string, version: number | null | undefined) => ['admin', 'version', typeId, version ?? 'none'] as const;

export function useAdminTypes() {
  return useQuery({ queryKey: ADMIN_TYPES_KEY, queryFn: adminService.listTypes, staleTime: 10_000 });
}

export function useCreateType() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateTypeRequest) => adminService.createType(body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ADMIN_TYPES_KEY });
      void qc.invalidateQueries({ queryKey: TYPES_QUERY_KEY });
    },
  });
}

/**
 * The draft of one type, or `draft: null` when none is open. A copy cached before this page opened (an earlier visit
 * to the editor, then Version history and back) is never shown: the editor takes its starting definition once, so it
 * waits for a read made since the page opened. The editor keeps the cache current as it saves.
 */
export function useAdminDraft(typeId: string | undefined, enabled = true) {
  const qc = useQueryClient();
  const cachedAtOpen = useState(() => qc.getQueryState(ADMIN_DRAFT_KEY(typeId ?? ''))?.dataUpdatedAt)[0];
  const query = useQuery({
    queryKey: ADMIN_DRAFT_KEY(typeId ?? ''),
    queryFn: () => adminService.getDraft(typeId ?? ''),
    enabled: enabled && typeId !== undefined && typeId !== '',
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
  });
  if (cachedAtOpen !== undefined && query.dataUpdatedAt === cachedAtOpen && query.isFetching) {
    return { ...query, data: undefined, isPending: true, isSuccess: false, isError: false, status: 'pending' } as unknown as typeof query;
  }
  return query;
}

/** What the server's draft differs by now, read fresh each time the Discard question is asked (`opening`) and when the draft moves meanwhile. */
export function useDiscardCount(typeId: string, revision: number, opening: number, enabled: boolean) {
  return useQuery({
    queryKey: ['admin', 'discard-count', typeId, revision, opening] as const,
    queryFn: () => adminService.diff(typeId),
    enabled,
    staleTime: 0,
    gcTime: 0,
  });
}

export function useOpenDraft(typeId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => adminService.openDraft(typeId),
    onSuccess: () => {
      dropTrials(qc);
      void qc.invalidateQueries({ queryKey: ADMIN_DRAFT_KEY(typeId) });
    },
  });
}

/** What the draft changes against the published version. Read again whenever the draft's revision moves. */
export function useDraftDiff(typeId: string, revision: number | undefined) {
  return useQuery({
    queryKey: ADMIN_DIFF_KEY(typeId, revision),
    queryFn: () => adminService.diff(typeId),
    enabled: revision !== undefined,
    staleTime: Infinity,
  });
}

/** The server's checks (the authority: it also knows the earlier versions and runs the routing examples). */
export function useServerLint(typeId: string) {
  return useMutation<AdminLintResponse>({ mutationFn: () => adminService.lint(typeId) });
}

export function useExplainOnServer(typeId: string) {
  return useMutation({ mutationFn: (body: ExplainRequest) => adminService.explain(typeId, body) });
}

/** A new draft can reuse a revision number, and a publish changes what "before" is: no trial kept under a number may be read as the answer for the next draft. */
const dropTrials = (qc: QueryClient): void => qc.removeQueries({ queryKey: ['admin', 'routing-trial'] });

/**
 * The draft's routing rules tried on the requests already sent. `revision` is the saved draft it is asked for, and it is part of the key:
 * a reply for an older revision is kept under its own key and never shown as the answer for a newer one. The last answer is kept while the
 * next one comes (`isPlaceholderData`), so the pane can say it belongs to an older edit instead of going blank.
 */
export function useRoutingTrial(typeId: string, revision: number) {
  return useQuery({
    queryKey: ['admin', 'routing-trial', typeId, revision] as const,
    queryFn: () => adminService.routingTrial(typeId),
    placeholderData: keepPreviousData,
    retry: false,
    staleTime: 60_000,
    gcTime: 60_000,
    refetchOnWindowFocus: false,
  });
}

export function usePublish(typeId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: PublishRequest) => adminService.publish(typeId, body),
    onSuccess: () => {
      dropTrials(qc);
      void qc.invalidateQueries({ queryKey: ['admin'] });
      void qc.invalidateQueries({ queryKey: TYPES_QUERY_KEY });
    },
  });
}

export function useDiscard(typeId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => adminService.discard(typeId),
    onSuccess: () => {
      dropTrials(qc);
      void qc.invalidateQueries({ queryKey: ['admin'] });
    },
  });
}

export function useVersions(typeId: string | undefined) {
  return useQuery({
    queryKey: ADMIN_VERSIONS_KEY(typeId ?? ''),
    queryFn: () => adminService.versions(typeId ?? ''),
    enabled: typeId !== undefined && typeId !== '',
    staleTime: 10_000,
  });
}

/** One published version with its diff against the one before. A published version never changes. */
export function useVersion(typeId: string | undefined, version: number | null | undefined) {
  return useQuery({
    queryKey: ADMIN_VERSION_KEY(typeId ?? '', version),
    queryFn: () => adminService.version(typeId ?? '', version ?? 0),
    enabled: typeId !== undefined && typeId !== '' && typeof version === 'number',
    staleTime: Infinity,
  });
}
