import type { DocumentOutcome } from '@intake/shared/ports/documents';

/** Thrown inside a reader to end it with a known outcome. */
export class OutcomeError extends Error {
  readonly outcome: DocumentOutcome;
  constructor(outcome: DocumentOutcome) {
    super(outcome);
    this.name = 'OutcomeError';
    this.outcome = outcome;
  }
}
