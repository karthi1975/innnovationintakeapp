// Attachment ports (ARCH: AttachmentStore (metadata) / BlobStore (bytes)).
import type { IsoTimestamp } from './models.ts';

export type AttachmentStatus = 'uploading' | 'scanning' | 'clean' | 'infected' | 'notScanned' | 'removed';

/** Attachment metadata item (`SUB#id / ATT#ulid`). */
export interface AttachmentRecord {
  id: string;
  submissionId: string;
  /** `attachments/<submissionId>/<attachmentId>`. */
  blobKey: string;
  displayName: string;
  contentType: string;
  size: number;
  status: AttachmentStatus;
  /** The uploader's oid. */
  uploadedBy: string;
  /** The uploader's name at upload time, for "added by" lines. */
  uploadedByName?: string;
  /** The uploader's role in words at upload time (for example "Business analyst", "Security reviewer"); what the owner reads instead of a name. */
  uploadedByRole?: string;
  uploadedAt: IsoTimestamp;
  /** Optional document kind tag (D09): lets one upload satisfy every required-document requirement that names the kind. */
  documentKindId?: string;
  /** Set when the file was removed: the row stays for staff, the bytes are gone. `byRole` is a role in words, never a name. */
  removal?: { at: IsoTimestamp; byRole: string; reason?: string };
  /** Epoch seconds; set only while uploading so abandoned uploads expire. */
  ttl?: number;
  version: number;
}

/**
 * Attachment metadata, stored beside the submission but off the root version.
 *
 * Contract: `put` fails with `ConflictError` if the id exists. `update` fails with
 * `ConflictError` unless `expectedVersion` matches, and bumps the version. `listBySubmission`
 * returns records in id (creation) order. Removing a file keeps its record (status `removed`, with `removal`); the bytes are deleted by the caller.
 */
export interface AttachmentStore {
  put(record: AttachmentRecord): Promise<void>;
  get(submissionId: string, id: string): Promise<AttachmentRecord | null>;
  listBySubmission(submissionId: string): Promise<AttachmentRecord[]>;
  update(record: AttachmentRecord, expectedVersion: number): Promise<AttachmentRecord>;
  remove(submissionId: string, id: string): Promise<void>;
}

export interface UploadTarget {
  url: string;
  /** Extra form fields the browser must send (empty for a plain PUT). */
  fields: Record<string, string>;
}

/**
 * Attachment bytes (S3 when deployed, disk locally, memory in tests).
 *
 * Contract: `createUpload` returns a short-lived target that accepts at most `maxBytes` of the
 * given content type. `createDownloadUrl` returns a short-lived URL that downloads with `fileName`
 * and never renders inline. `head` returns null for a missing key. `delete` of a missing key
 * succeeds. `tag` replaces the object's tag set (the malware scan result is written this way).
 */
export interface BlobStore {
  createUpload(key: string, opts: { contentType: string; maxBytes: number; expiresInSeconds: number }): Promise<UploadTarget>;
  createDownloadUrl(key: string, fileName: string, expiresInSeconds: number): Promise<string>;
  head(key: string): Promise<{ size: number; contentType: string; tags: Record<string, string> } | null>;
  delete(key: string): Promise<void>;
  tag(key: string, tags: Record<string, string>): Promise<void>;
  /** The bytes of an object, or null for a missing key. Used only by the worker that reads documents for scoring (D-59). */
  read(key: string): Promise<Uint8Array | null>;
}

/** Which file to check. The storage key is for the scanner only; it never reaches a response. */
export interface ScanRef {
  submissionId: string;
  attachmentId: string;
  blobKey: string;
}

/**
 * Checks an uploaded file for malware (a cloud scanner when deployed, the local sample check on a local run).
 *
 * Contract: `requestScan` returns once the request is taken, not when the check ends. Later, exactly one `applyScanResult`
 * call follows with `clean` or `infected`; or none while the scanner is down, and the file stays "being checked".
 */
export interface MalwareScanner {
  requestScan(ref: ScanRef): Promise<void>;
}
