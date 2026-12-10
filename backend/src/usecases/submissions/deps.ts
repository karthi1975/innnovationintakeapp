// What the submission use-cases need: ports only (no adapters, no SDK).
import type { Clock, DefinitionProvider, DefinitionStore, IdGenerator, SubmissionReader, SubmissionWriter } from '@intake/shared/ports/index';

export interface SubmissionDeps {
  definitions: DefinitionProvider;
  /** Used once per type, to mark its first submitted request (D-50). */
  definitionStore: DefinitionStore;
  submissionReader: SubmissionReader;
  submissionWriter: SubmissionWriter;
  clock: Clock;
  ids: IdGenerator;
}
