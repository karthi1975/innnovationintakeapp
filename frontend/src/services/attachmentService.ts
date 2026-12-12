/**
 * The file attachments API (`shared/src/api/attachments.ts`): list, start an upload, send the bytes, complete it,
 * a short-lived download link, remove. Failures are turned into a plain `ApiFailure` by `toApiFailure`.
 *
 * The bytes do not go through the app's API client: the link the server hands out is complete and signed, and the
 * sign-in headers must not be sent to storage. `blobApi` is its own client, so a test can answer it on its own.
 */
import type {
  AttachmentResponse,
  DownloadAttachmentResponse,
  ListAttachmentsResponse,
  RemoveAttachmentRequest,
  RemoveAttachmentResponse,
  RetagAttachmentRequest,
  StartAttachmentRequest,
  StartAttachmentResponse,
  UploadInstruction,
} from '@intake/shared/api/attachments';
import axios from 'axios';
import { endpoints } from '../config/api.ts';
import { del, get, post, put } from './api.ts';

/** Plain client for the storage link. No base address, no sign-in headers, and no timeout (a large file takes its time). */
export const blobApi = axios.create({ timeout: 0 });

/** The person cancelled the upload before the bytes were all sent. Nothing was added. */
export class UploadCancelled extends Error {
  constructor() {
    super('The upload was cancelled.');
    this.name = 'UploadCancelled';
  }
}

/** The server accepted the upload but the bytes did not reach storage. Said in words as "the upload did not finish". */
export class UploadTransferFailed extends Error {
  constructor(public readonly status: number | undefined) {
    super('The upload did not finish.');
    this.name = 'UploadTransferFailed';
  }
}

export const attachmentService = {
  list: (id: string): Promise<ListAttachmentsResponse> => get<ListAttachmentsResponse>(endpoints.attachments(id)),
  start: (id: string, body: StartAttachmentRequest): Promise<StartAttachmentResponse> => post<StartAttachmentResponse>(endpoints.attachments(id), body),
  /** PUT the file to the link the server gave, with the headers it named. `onProgress` gets bytes sent and the total. */
  putBytes: async (upload: UploadInstruction, file: File, onProgress: (sent: number, total: number) => void, signal?: AbortSignal): Promise<void> => {
    try {
      await blobApi.put(upload.url, file, {
        headers: upload.headers,
        onUploadProgress: (e) => onProgress(e.loaded, e.total ?? file.size),
        ...(signal !== undefined ? { signal } : {}),
      });
    } catch (error) {
      if (axios.isCancel(error)) throw new UploadCancelled();
      throw new UploadTransferFailed(axios.isAxiosError(error) ? error.response?.status : undefined);
    }
  },
  complete: (id: string, aid: string): Promise<AttachmentResponse> => post<AttachmentResponse>(endpoints.attachmentAction(id, aid, 'complete'), {}),
  download: (id: string, aid: string): Promise<DownloadAttachmentResponse> => get<DownloadAttachmentResponse>(endpoints.attachmentAction(id, aid, 'download')),
  /** Change the kind of document a file is tagged as (`null` clears it). */
  retag: (id: string, aid: string, body: RetagAttachmentRequest): Promise<AttachmentResponse> => put<AttachmentResponse>(endpoints.attachmentAction(id, aid, 'kind'), body),
  /** A BA or Admin gives a reason; the server asks for it (409 `REASON_REQUIRED`) when it is missing. */
  remove: (id: string, aid: string, body: RemoveAttachmentRequest): Promise<RemoveAttachmentResponse> => del<RemoveAttachmentResponse>(endpoints.attachment(id, aid), { data: body }),
};
