/** File attachments on a request: the list, the upload (start, send, complete), the download link and removal (page -> hook -> service). */
import type { AttachmentDto, ListAttachmentsResponse, RemoveAttachmentRequest, RetagAttachmentRequest } from '@intake/shared/api/attachments';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { listsChanged } from './listsChanged.ts';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { contentTypeOf } from '../../services/attachmentRules.ts';
import { attachmentService } from '../../services/attachmentService.ts';
import { DOORS_QUERY_KEY } from './useDoors.ts';

export const ATTACHMENTS_QUERY_KEY = (id: string) => ['attachments', id] as const;

/** How often the list is read again while a file is still uploading or being scanned. A test shortens it. */
export const AttachmentPollContext = createContext(2000);

/** How long the list keeps refreshing while a file is still being checked (ARCH-local-mock 2.2). After this it says so and waits for a manual refresh. */
export const CHECK_REFRESH_LIMIT_MS = 120_000;

/** The files of a request, with the limits and whether adding is on here. Read again while any file is not settled. */
export function useAttachments(id: string | undefined, enabled = true) {
  const pollMs = useContext(AttachmentPollContext);
  const qc = useQueryClient();
  const seen = useRef<Map<string, { status: string; tagged: boolean }>>(new Map());
  const [stalled, setStalled] = useState(false);
  const [round, setRound] = useState(0);
  const query = useQuery<ListAttachmentsResponse>({
    queryKey: ATTACHMENTS_QUERY_KEY(id ?? ''),
    queryFn: () => attachmentService.list(id ?? ''),
    enabled: enabled && id !== undefined && id !== '',
    retry: false,
    staleTime: 5_000,
    refetchInterval: (q) => (stalled ? false : q.state.data?.items.some((a) => a.status === 'scanning' || a.status === 'uploading') ? pollMs : false),
  });
  // A tagged file that has just become ready can complete a document requirement: read the IT domain work again.
  const items = query.data?.items;
  // Refreshing stops two minutes after a file started being checked; a manual refresh starts the two minutes again.
  const checking = items?.some((a) => a.status === 'scanning' || a.status === 'uploading') === true;
  useEffect(() => {
    if (!checking) return undefined;
    const timer = setTimeout(() => setStalled(true), CHECK_REFRESH_LIMIT_MS);
    return () => {
      clearTimeout(timer);
      setStalled(false);
    };
  }, [checking, round]);
  const refresh = useCallback(() => {
    setRound((n) => n + 1);
    void query.refetch();
  }, [query]);
  useEffect(() => {
    if (!items || id === undefined) return;
    const before = seen.current;
    const turnedReady = items.some((f) => f.status === 'clean' && f.documentKindId !== null && (before.get(f.id)?.status === 'scanning' || before.get(f.id)?.status === 'uploading'));
    seen.current = new Map(items.map((f) => [f.id, { status: f.status, tagged: f.documentKindId !== null }]));
    if (turnedReady) void Promise.all([qc.invalidateQueries({ queryKey: DOORS_QUERY_KEY(id) }), listsChanged(qc)]);
  }, [items, id, qc]);
  /** `stalled`: a file is still being checked after the limit, so the list no longer refreshes by itself. */
  return { ...query, stalled, refresh };
}

export interface UploadOptions {
  /** Tag the file as the document a requirement asks for. */
  documentKindId?: string | undefined;
  /** Bytes sent and the total, while the file is on its way. */
  onProgress?: ((sent: number, total: number) => void) | undefined;
  /** Aborting it stops the send; nothing is added. */
  signal?: AbortSignal | undefined;
}

/**
 * The three steps of one upload, in order: ask the server (limits, who, which kind), send the bytes to the link it
 * gave, tell the server they are there. Afterwards the files and the IT domain work are read again, because a tagged
 * file can complete a requirement. Any step's failure is thrown as it came, for the caller to say in words.
 */
export function useUploadFile(id: string): (file: File, options?: UploadOptions) => Promise<AttachmentDto> {
  const qc = useQueryClient();
  return useCallback(
    async (file, options = {}) => {
      const started = await attachmentService.start(id, {
        filename: file.name,
        contentType: contentTypeOf(file),
        size: file.size,
        ...(options.documentKindId !== undefined ? { documentKindId: options.documentKindId } : {}),
      });
      await attachmentService.putBytes(started.upload, file, (sent, total) => options.onProgress?.(sent, total), options.signal);
      const done = await attachmentService.complete(id, started.attachment.id);
      await Promise.all([qc.invalidateQueries({ queryKey: ATTACHMENTS_QUERY_KEY(id) }), qc.invalidateQueries({ queryKey: DOORS_QUERY_KEY(id) }), listsChanged(qc)]);
      return done.attachment;
    },
    [id, qc],
  );
}

export function useAttachmentActions(id: string) {
  const qc = useQueryClient();
  const refresh = async (): Promise<void> => {
    await Promise.all([qc.invalidateQueries({ queryKey: ATTACHMENTS_QUERY_KEY(id) }), qc.invalidateQueries({ queryKey: DOORS_QUERY_KEY(id) }), listsChanged(qc)]);
  };
  return {
    /** The short-lived link to the file's bytes. */
    download: useMutation({ mutationFn: (aid: string) => attachmentService.download(id, aid) }),
    retag: useMutation({
      mutationFn: (v: { aid: string; body: RetagAttachmentRequest }) => attachmentService.retag(id, v.aid, v.body),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: (v: { aid: string; body: RemoveAttachmentRequest }) => attachmentService.remove(id, v.aid, v.body),
      onSuccess: refresh,
    }),
  };
}
