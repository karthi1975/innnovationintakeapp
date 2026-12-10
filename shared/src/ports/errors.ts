// Errors that cross a port boundary. Adapters throw them; use-cases and the handler pipeline map them.

/** Thrown by a writer when the expected version no longer matches, or a `notExists` guard failed. */
export class ConflictError extends Error {
  readonly currentVersion: number | undefined;
  constructor(entity: string, currentVersion?: number) {
    super(`conflict on ${entity}`);
    this.name = 'ConflictError';
    this.currentVersion = currentVersion;
  }
}

/** Why an AI job failed. Mirrors the job item's `errorCode`. */
export type AiErrorCode = 'not_configured' | 'timeout' | 'rate_limited' | 'unavailable' | 'invalid_output';

/** Thrown by an `LlmClient`. The message never contains prompt or answer text. */
export class LlmError extends Error {
  readonly errorCode: AiErrorCode;
  constructor(errorCode: AiErrorCode) {
    super(errorCode);
    this.name = 'LlmError';
    this.errorCode = errorCode;
  }
}
