// Errors a use-case throws on purpose. The handler pipeline maps each to its response (ARCH
// "Handler pipeline" step 5). Anything else that escapes is a 500 with metadata-only logging.
import type { ErrorCode, FieldErrors } from '@intake/shared/api/common';

export interface DomainErrorExtras {
  fieldErrors?: FieldErrors;
  blockedBy?: string[];
  currentVersion?: number;
  currentAnswers?: Record<string, unknown>;
  entity?: string;
}

export class DomainError extends Error {
  readonly code: ErrorCode;
  readonly extras: DomainErrorExtras;
  constructor(code: ErrorCode, message: string, extras: DomainErrorExtras = {}) {
    super(message);
    this.name = 'DomainError';
    this.code = code;
    this.extras = extras;
  }
}

export const notFound = (message: string): DomainError => new DomainError('NOT_FOUND', message);
export const forbidden = (message: string): DomainError => new DomainError('FORBIDDEN', message);
export const invalid = (message: string, fieldErrors?: FieldErrors): DomainError =>
  new DomainError('VALIDATION', message, fieldErrors ? { fieldErrors } : {});
