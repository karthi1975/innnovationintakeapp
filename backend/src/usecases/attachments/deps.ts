// What the attachment use-cases need: the submission and door ports, the attachment store and the bytes. Ports only.
import type { AttachmentConfig } from '@intake/shared/api/attachments';
import type { Capabilities } from '@intake/shared/api/me';
import type { AttachmentStore, BlobStore, MalwareScanner } from '@intake/shared/ports/attachments';
import type { DoorStore } from '@intake/shared/ports/doors';
import type { SubmissionDeps } from '../submissions/deps.ts';

export interface AttachmentDeps extends SubmissionDeps {
  doors: DoorStore;
  attachments: AttachmentStore;
  blobs: BlobStore;
  /** Asked to check a file when `attachmentConfig.scanning` is `'external'`. Absent: the file waits for a result from elsewhere. */
  scanner?: MalwareScanner;
  /** Limits, and whether files are virus-scanned here. */
  attachmentConfig: AttachmentConfig;
  /** `attachmentsAvailable` is false in a deployed stage without malware scanning (D-43). */
  capabilities: Capabilities;
}
