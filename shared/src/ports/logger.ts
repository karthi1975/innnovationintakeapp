// MetadataLogger (ARCH ADR-5, handler pipeline step 6): metadata only, by construction.
import type { AiJobTask } from './ai.ts';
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

/** The class name of an error, for a log. Never its message: that may carry item content. */
export function errorName(error: unknown): SafeId {
  const raw = error instanceof Error ? error.name : 'Error';
  return (SAFE_ID.test(raw) ? raw : 'Error') as SafeId;
}

/**
 * Why a model suggestion was dropped (prefill): a closed set of codes, never text. `unknownKey`: a key the model
 * made up; `shape`: an entry that is not an object with a text quote; `value`: an answer that does not fit its
 * question; `quote`: a quote that is too long or not word for word in the person's text; `followUpHidden`: a
 * follow-up that would not be shown; `alreadyAnswered`: a question that already has a saved answer; `sponsorNotOnList`: a sponsor name that matches no
 * active sponsor on the approved list (or more than one); `instructionShaped`: a quote (or its sentence) that talks to the reader or the form
 * instead of describing the request; `copiedFromPast` (door draft with past requests): an answer or brief point whose words come from a past
 * request and not from this one, or whose quote is found only in a past request; `pastRef`: a comparison that names a past request that
 * was not given to the model (or is not among the job's `contextRefs`).
 *
 * `routingAdds` (ARCH-ai-routing-adds 3.4, 4.1): `unknownCriterion`: a criterion id that is not in the definition; `alreadyRouted` / `blocked` /
 * `derived`: none of the criterion's domains is a candidate (routed already, taken off by a person, or never addable: pass 2 or manual);
 * `negated`: a quote in a negated or mention-only sentence; `noEvidence`: no quote survived; `inference`: the one-sentence reason is empty,
 * too long, instruction-shaped or holds a link; `duplicate`: a second item for a domain another item adds; `overCap`: more adds than the cap;
 * `prerequisite`: the criterion requires another one that the request's answers do not establish and the reply does not carry;
 * `noOwnEvidence`: the criterion lists evidence terms of its own and no surviving quote (or its sentence) holds one outside a negated or inside-only sentence.
 */
export const AI_DROP_REASONS = ['unknownKey', 'shape', 'value', 'quote', 'followUpHidden', 'alreadyAnswered', 'sponsorNotOnList', 'instructionShaped', 'copiedFromPast', 'pastRef', 'unknownCriterion', 'alreadyRouted', 'blocked', 'derived', 'negated', 'noEvidence', 'inference', 'duplicate', 'overCap', 'prerequisite', 'noOwnEvidence'] as const;
export type AiDropReason = (typeof AI_DROP_REASONS)[number];
/** How many suggestions were dropped for each reason. */
export type AiDropCounts = Readonly<Record<AiDropReason, number>>;

/**
 * The closed set of events. Every field is a number, a boolean, a string-literal union or a
 * `SafeId`. There is deliberately no `message`, `text`, `detail` or index signature.
 */
export type MetadataEvent =
  | { kind: 'request'; route: SafeId; status: number; latencyMs: number }
  | { kind: 'error'; route: SafeId; code: ErrorCode; errName: SafeId }
  | { kind: 'conflict'; route: SafeId; entity: 'submission' | 'definition' | 'attachment' | 'aiJob' | 'catalog' | 'sponsor' | 'setting' }
  | { kind: 'transition'; typeId: SafeId; transitionId: SafeId; allowed: boolean }
  | {
      kind: 'aiJob';
      task: AiJobTask;
      jobId: SafeId;
      /** `superseded`: a routing job that no longer held the lock ended quietly; a newer job covers the request. */
      outcome: 'succeeded' | 'failed' | 'superseded';
      errorCode?: AiErrorCode;
      model?: SafeId;
      promptVersion?: SafeId;
      tokensIn?: number;
      tokensOut?: number;
      dropped?: number;
      /** `dropped` split by reason. */
      droppedBy?: AiDropCounts;
      /** The questions whose suggestion was dropped (ids only, never a value or a quote). */
      droppedQuestionIds?: readonly SafeId[];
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
