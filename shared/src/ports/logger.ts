// MetadataLogger (ARCH ADR-5, handler pipeline step 6): metadata only, by construction.
import type { AiTaskKind } from '../definitions/types.ts';
import type { ErrorCode } from '../api/common.ts';
import type { AiErrorCode } from './errors.ts';

declare const SAFE: unique symbol;

/**
 * A short identifier or code: 1-128 chars of letters, digits and `_ : . # / { } -`, no spaces.
 * Branded so a plain string (such as an answer or a prompt) does not type-check; `safeId` is the
 * only constructor and it rejects anything containing whitespace or other text characters.
 */
export type SafeId = string & { readonly [SAFE]: true };

const SAFE_ID = /^[A-Za-z0-9_:.#/{}-]{1,128}$/;

export function safeId(value: string): SafeId {
  if (!SAFE_ID.test(value)) throw new Error('not a safe identifier');
  return value as SafeId;
}

/**
 * The closed set of events. Every field is a number, a boolean, a string-literal union or a
 * `SafeId`. There is deliberately no `message`, `text`, `detail` or index signature.
 */
export type MetadataEvent =
  | { kind: 'request'; route: SafeId; status: number; latencyMs: number }
  | { kind: 'error'; route: SafeId; code: ErrorCode; errName: SafeId }
  | { kind: 'conflict'; route: SafeId; entity: 'submission' | 'definition' | 'attachment' | 'aiJob' | 'catalog' }
  | { kind: 'transition'; typeId: SafeId; transitionId: SafeId; allowed: boolean }
  | {
      kind: 'aiJob';
      task: AiTaskKind;
      jobId: SafeId;
      outcome: 'succeeded' | 'failed';
      errorCode?: AiErrorCode;
      model?: SafeId;
      promptVersion?: SafeId;
      tokensIn?: number;
      tokensOut?: number;
      dropped?: number;
      latencyMs?: number;
    }
  | { kind: 'startup'; stage: SafeId; table: SafeId };

/**
 * Structured logging of metadata events.
 *
 * Contract: each call emits exactly one event, as JSON, with no field added by the adapter that
 * could carry request or item content. Logging never throws and never blocks the request.
 */
export interface MetadataLogger {
  info(event: MetadataEvent): void;
  warn(event: MetadataEvent): void;
  error(event: MetadataEvent): void;
}
