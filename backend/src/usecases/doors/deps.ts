// What the door use-cases need: the submission ports plus the door store. Ports only (no adapters, no SDK).
import type { AttachmentStore } from '@intake/shared/ports/attachments';
import type { DoorStore } from '@intake/shared/ports/doors';
import type { SubmissionDeps } from '../submissions/deps.ts';

export interface DoorDeps extends SubmissionDeps {
  doors: DoorStore;
  /** Where a required document's tagged files are read from (D09). Absent: no file counts. */
  attachments?: AttachmentStore;
}
