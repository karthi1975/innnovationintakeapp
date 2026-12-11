// What the door use-cases need: the submission ports plus the door store. Ports only (no adapters, no SDK).
import type { DoorStore } from '@intake/shared/ports/doors';
import type { SubmissionDeps } from '../submissions/deps.ts';

export interface DoorDeps extends SubmissionDeps {
  doors: DoorStore;
}
