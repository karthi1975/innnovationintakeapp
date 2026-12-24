// DocumentTextExtractor (ARCH section 5, ADR-D9): turns an uploaded file into bounded plain text for AI scoring.
// A pure port: bytes in, text or an outcome code out. No storage, no network, no model call.
import type { SafeId } from './logger.ts';

/** How to read a spreadsheet: `hecvat4` knows the HECVAT 4.x layout, `generic` dumps non-empty cells. */
export type ExtractionProfile = 'hecvat4' | 'generic';

/** Why a file could not be read. The job carries on without it. */
export const DOCUMENT_OUTCOMES = [
  'unsupportedType',
  'tooLarge',
  'encrypted',
  'noText',
  'corrupt',
  'timeout',
  'overBudget',
  'containerRefused',
  'busy',
] as const;
export type DocumentOutcome = (typeof DOCUMENT_OUTCOMES)[number];

export interface DocumentTextInput {
  readonly bytes: Uint8Array;
  /** The declared MIME type (parameters such as `; charset` are ignored). */
  readonly contentType: string;
  readonly profile: ExtractionProfile;
  /** How many characters the caller can still spend on the whole job; `<= 0` gives `overBudget`. */
  readonly remainingBudgetChars?: number;
  /** Who asked (an opaque id, never logged): one person may hold only a few places in the reading queue. */
  readonly requestedBy?: string;
  /** For the log event only. */
  readonly attachmentId?: SafeId;
  /** For the log event only (a plain string id; this port does not depend on the definitions). */
  readonly documentKindId?: SafeId;
}

export interface ExtractedDocumentText {
  readonly ok: true;
  readonly text: string;
  readonly chars: number;
  readonly truncated: boolean;
  /** Human wording of where reading stopped, for example "read the first 40000 characters (rows up to Product!B84)". */
  readonly truncationLocator?: string;
  /** Plain notes for the reader of the result, for example that the HECVAT profile fell back to generic. */
  readonly notes: readonly string[];
}

export interface DocumentNotRead {
  readonly ok: false;
  readonly outcome: DocumentOutcome;
}

export type DocumentTextResult = ExtractedDocumentText | DocumentNotRead;

/** Never throws: every failure is an outcome. */
export interface DocumentTextExtractor {
  extract(input: DocumentTextInput): Promise<DocumentTextResult>;
}

/** Metadata only: no text and no filename, by construction. */
export interface DocExtractEvent {
  readonly kind: 'docExtract';
  readonly attachmentId?: SafeId;
  readonly documentKindId?: SafeId;
  readonly contentType: string;
  readonly bytes: number;
  readonly chars: number;
  readonly truncated: boolean;
  readonly outcome: 'ok' | DocumentOutcome;
  readonly ms: number;
}

export interface DocExtractLog {
  record(event: DocExtractEvent): void;
}
