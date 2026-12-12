export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// Sample files on requests. Each goes through the real upload use-cases as a person, then through the local sample virus
// check with no delay, so it ends `clean` (or `infected`, with its bytes deleted, when it holds the test string). No file is
// committed: the bytes are made here. Skipped when the store cannot take bytes directly (only the disk and test stores can).
import type { AuthContext } from '@intake/shared/ports/models';
import type { HandlerDeps } from '../../../http/types.ts';
import { completeAttachment, startAttachment } from '../../../usecases/attachments/index.ts';
import { SampleVirusCheck } from '../../scan/SampleVirusCheck.ts';

interface ObjectWriter {
  writeObject(key: string, bytes: Uint8Array, contentType: string): Promise<void>;
}
const canWrite = (b: unknown): b is ObjectWriter => typeof (b as Partial<ObjectWriter>).writeObject === 'function';

export interface SampleFile {
  filename: string;
  contentType: string;
  bytes: Uint8Array;
  /** The document kind to tag it with (for example `hecvat`). */
  documentKindId?: string;
}

export const textBytes = (s: string): Uint8Array => new TextEncoder().encode(s);

/** True when the file was added. */
export async function attachSampleFile(deps: HandlerDeps, who: AuthContext, submissionId: string, file: SampleFile): Promise<boolean> {
  const blobs = deps.blobs;
  if (!canWrite(blobs)) return false;
  const scanner = new SampleVirusCheck({ blobs, attachments: deps.attachments, delayMs: () => 0, wait: async () => undefined });
  const withCheck: HandlerDeps = { ...deps, scanner, attachmentConfig: { ...deps.attachmentConfig, scanning: 'external' } };
  const started = await startAttachment(withCheck, who, submissionId, {
    filename: file.filename,
    contentType: file.contentType,
    size: file.bytes.length,
    ...(file.documentKindId !== undefined ? { documentKindId: file.documentKindId } : {}),
  });
  const record = await deps.attachments.get(submissionId, started.attachment.id);
  if (!record) throw new Error('seed: the attachment record is missing');
  await blobs.writeObject(record.blobKey, file.bytes, file.contentType);
  await completeAttachment(withCheck, who, submissionId, started.attachment.id);
  await scanner.idle();
  return true;
}
