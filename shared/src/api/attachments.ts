// File attachments on a request (ARCH "Attachments", ADR-13, D-42, D-43; D09 adds the document kind tag).
// Pure types and the file rules: the server and the browser both import them, so the screen can warn before an
// upload and the server enforces the same limits. Nothing here touches storage.
//
//   GET    /api/submissions/{id}/attachments                      list (anyone who may read the request)
//   POST   /api/submissions/{id}/attachments                      start an upload: checks limits, returns where to send the bytes
//   POST   /api/submissions/{id}/attachments/{aid}/complete       the bytes are uploaded: check them, then scan (or mark not scanned)
//   GET    /api/submissions/{id}/attachments/{aid}/download       a short-lived link (5 minutes)
//   DELETE /api/submissions/{id}/attachments/{aid}                remove ({reason}: required for a BA or Admin)
//   PUT    /api/submissions/{id}/attachments/{aid}/kind           re-tag the document kind ({documentKindId | null})
import type { AttachmentStatus } from '../ports/attachments.ts';
import type { IsoTimestamp } from '../ports/models.ts';

export type { AttachmentStatus };

/** The allowed file types (D-42). The server checks the MIME type and the extension. */
export const ATTACHMENT_TYPES = [
  { ext: 'pdf', label: 'PDF', mimes: ['application/pdf'] },
  { ext: 'docx', label: 'Word (.docx)', mimes: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'] },
  { ext: 'xlsx', label: 'Excel (.xlsx)', mimes: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'] },
  { ext: 'pptx', label: 'PowerPoint (.pptx)', mimes: ['application/vnd.openxmlformats-officedocument.presentationml.presentation'] },
  { ext: 'png', label: 'PNG image', mimes: ['image/png'] },
  { ext: 'jpeg', label: 'JPEG image', mimes: ['image/jpeg'] },
  { ext: 'txt', label: 'plain text (.txt)', mimes: ['text/plain'] },
  { ext: 'csv', label: 'CSV (.csv)', mimes: ['text/csv', 'application/csv', 'application/vnd.ms-excel'] },
] as const;

export type AttachmentExtension = (typeof ATTACHMENT_TYPES)[number]['ext'];

/** Limits are configuration with these defaults (D-42). */
export interface AttachmentLimits {
  maxFileBytes: number;
  maxFiles: number;
  maxTotalBytes: number;
}

export const DEFAULT_ATTACHMENT_LIMITS: AttachmentLimits = { maxFileBytes: 25 * 1024 * 1024, maxFiles: 20, maxTotalBytes: 100 * 1024 * 1024 };

/** How long a download link works (ARCH: 5 minutes). */
export const ATTACHMENT_LINK_SECONDS = 300;
/** How long an upload link works, and how long an unfinished upload keeps counting toward the limits. */
export const ATTACHMENT_UPLOAD_SECONDS = 900;

/** Who checks files for malware: nobody (local run), or an outside scanner that reports back with a result. */
export type AttachmentScanning = 'none' | 'external';

/** Attachment configuration (a deployed stage and the local run differ only in these values). */
export interface AttachmentConfig {
  limits: AttachmentLimits;
  scanning: AttachmentScanning;
  /** Replaces the words for some statuses (the local sample check says it is a sample). Absent: `STATUS_LABEL`. */
  statusLabels?: Partial<Record<AttachmentStatus, string>>;
}

export const LOCAL_ATTACHMENT_CONFIG: AttachmentConfig = { limits: DEFAULT_ATTACHMENT_LIMITS, scanning: 'none' };

/** Words for the local sample virus check. It is labelled as a sample so nobody mistakes it for a real scanner. */
export const SAMPLE_CHECK_STATUS_LABELS: Partial<Record<AttachmentStatus, string>> = {
  scanning: 'Checking for viruses (sample check, local only)',
  clean: 'No virus found by the sample check (local only, not a real scanner)',
  infected: 'Blocked by the sample virus check. The file was deleted.',
};

/** The local run with the sample virus check on. Never used in a deployed stage. */
export const SAMPLE_CHECK_ATTACHMENT_CONFIG: AttachmentConfig = { limits: DEFAULT_ATTACHMENT_LIMITS, scanning: 'external', statusLabels: SAMPLE_CHECK_STATUS_LABELS };

export const NOT_SCANNED_LABEL = 'Not virus-scanned (local development)';

/** The extension of a file name in lower case, with `jpg` read as `jpeg`; null when there is none. */
export function extensionOf(filename: string): string | null {
  const dot = filename.lastIndexOf('.');
  if (dot < 0 || dot === filename.length - 1) return null;
  const ext = filename.slice(dot + 1).toLowerCase();
  return ext === 'jpg' ? 'jpeg' : ext;
}

export function typeOfExtension(ext: string | null): (typeof ATTACHMENT_TYPES)[number] | undefined {
  return ATTACHMENT_TYPES.find((t) => t.ext === ext);
}

/** "PDF, Word (.docx) and Excel (.xlsx)". */
export function listInWords(labels: readonly string[]): string {
  if (labels.length <= 1) return labels.join('');
  return `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}`;
}

export const allowedTypesInWords = (exts: readonly string[] = ATTACHMENT_TYPES.map((t) => t.ext)): string =>
  listInWords(exts.map((e) => typeOfExtension(e)?.label ?? e));

/** Whether a MIME type and a file name are allowed together; otherwise a plain sentence saying what is allowed. */
export function checkFileType(filename: string, contentType: string): { ok: true; ext: AttachmentExtension } | { ok: false; message: string } {
  const type = typeOfExtension(extensionOf(filename));
  const mime = contentType.split(';')[0]?.trim().toLowerCase() ?? '';
  if (!type || !(type.mimes as readonly string[]).includes(mime)) return { ok: false, message: `This kind of file can't be attached. You can attach ${allowedTypesInWords()}.` };
  return { ok: true, ext: type.ext };
}

export function formatBytes(n: number): string {
  if (n >= 1024 * 1024) return `${Math.round((n / (1024 * 1024)) * 10) / 10} MB`;
  if (n >= 1024) return `${Math.round(n / 1024)} KB`;
  return `${n} bytes`;
}

export interface StartAttachmentRequest {
  filename: string;
  contentType: string;
  size: number;
  /** Tag the file as a required document of this kind (D09). Omit for a plain attachment. */
  documentKindId?: string | null | undefined;
}

/** The status in words, as staff read it. The owner reads "A file was removed" for a removed file. */
export const STATUS_LABEL: Record<AttachmentStatus, string> = {
  uploading: 'Uploading',
  scanning: 'Being checked for viruses',
  clean: 'Checked: no virus found',
  infected: 'This file was blocked by the virus scan',
  notScanned: NOT_SCANNED_LABEL,
  removed: 'This file was removed',
};

/** What the owner reads, and the name shown in place of the file's, for a removed file. */
export const REMOVED_FOR_OWNER = 'A file was removed';

/** One file on a request, as one person sees it. The storage key is never sent. */
export interface AttachmentDto {
  id: string;
  /** The original file name, for display only. */
  displayName: string;
  contentType: string;
  size: number;
  status: AttachmentStatus;
  /** The status in words, e.g. "Not virus-scanned (local development)" or "This file was blocked by the virus scan". */
  statusLabel: string;
  documentKindId: string | null;
  /** Staff get the person (id and name). The owner gets a label only ("You", or the role such as "Business analyst") and no id. */
  uploadedBy: { oid?: string; name: string };
  uploadedAt: IsoTimestamp;
  /** Uploaded by the person asking. */
  mine: boolean;
  /** Download is open to this person and the file's status allows it. */
  downloadable: boolean;
  /** This person may remove it now (a BA or Admin must give a reason). */
  canRemove: boolean;
  /** Removing it needs a reason (a BA or an admin removing a file; the policy says so). Only meaningful when `canRemove`. */
  reasonRequired: boolean;
  canRetag: boolean;
  /** Only on a removed file. Staff also get the role that removed it and the reason; the owner gets the date only. */
  removal?: { at: IsoTimestamp; by?: string; reason?: string };
}

export interface AttachmentLimitsView {
  maxFileBytes: number;
  maxFiles: number;
  maxTotalBytes: number;
  allowedExtensions: AttachmentExtension[];
  /** Plain-words sentence for the upload control. */
  allowedInWords: string;
}

/** A kind of document the request type uses, for choosing a file's kind. */
export interface AttachmentKindView {
  id: string;
  label: string;
  acceptedExtensions: string[];
}

export interface ListAttachmentsResponse {
  items: AttachmentDto[];
  /** The kinds of document this request type uses (empty when it has none). A file is re-tagged to one of these. */
  kinds: AttachmentKindView[];
  /** This person may add a file now (the policy for `attachFile`, and uploads are on). */
  canAdd: boolean;
  limits: AttachmentLimitsView;
  /** False when uploads are off in this stage (D-43). The screen says why. */
  available: boolean;
  /** Whether files are virus-scanned here; false on a local run. */
  scanned: boolean;
  /** What the person who handles this request is called on its type: "Intake coordinator" or "Business analyst". Absent from an older server. */
  intakeRole?: string;
}

/** Where to send the bytes. A plain PUT of the file body to `url` with the headers given. */
export interface UploadInstruction {
  method: 'PUT';
  url: string;
  /** Extra form fields (empty for a plain PUT). */
  fields: Record<string, string>;
  /** Headers the PUT must carry. */
  headers: Record<string, string>;
  expiresAt: IsoTimestamp;
}

export interface StartAttachmentResponse {
  attachment: AttachmentDto;
  upload: UploadInstruction;
}

export interface AttachmentResponse {
  attachment: AttachmentDto;
}

export interface DownloadAttachmentResponse {
  url: string;
  fileName: string;
  /** Links stop working after 5 minutes. */
  expiresAt: IsoTimestamp;
}

export interface RemoveAttachmentRequest {
  /** Required from a BA or Admin. */
  reason?: string | undefined;
}

export interface RemoveAttachmentResponse {
  removed: true;
  id: string;
}

export interface RetagAttachmentRequest {
  /** null clears the tag. */
  documentKindId: string | null;
}
