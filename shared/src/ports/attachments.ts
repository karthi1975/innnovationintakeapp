// Attachment ports (ARCH: AttachmentStore (metadata) / BlobStore (bytes)).
import type { IsoTimestamp } from './models.ts';

export type AttachmentStatus = 'uploading' | 'scanning' | 'clean' | 'infected' | 'notScanned';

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
  uploadedBy: string;
  uploadedAt: IsoTimestamp;
  /** Epoch seconds; set only while uploading so abandoned uploads expire. */
  ttl?: number;
  version: number;
}

/**
 * Attachment metadata, stored beside the submission but off the root version.
 *
 * Contract: `put` fails with `ConflictError` if the id exists. `update` fails with
 * `ConflictError` unless `expectedVersion` matches, and bumps the version. `listBySubmission`
 * returns records in id (creation) order. Removing a record never touches the bytes.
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
}
