// The DocumentTextExtractor adapter (ARCH section 5): picks a reader by declared type, checks size, runs it under a
// timeout, and logs one metadata-only event. It never throws; every failure is an outcome.
import {
  type DocExtractLog,
  type DocumentOutcome,
  type DocumentTextExtractor,
  type DocumentTextInput,
  type DocumentTextResult,
} from '@intake/shared/ports/documents';
import { OutcomeError } from './OutcomeError.ts';
import { readDocx } from './readDocx.ts';
import { readPdf } from './readPdf.ts';
import { readPlain } from './readPlain.ts';
import type { DocumentReader } from './readers.ts';
import { readXlsx } from './readXlsx.ts';

export const DOCUMENT_LIMITS = {
  charsPerDocument: 40_000,
  timeoutMs: 15_000,
  maxInputBytes: 25 * 1024 * 1024,
} as const;

export type ReaderKind = 'xlsx' | 'pdf' | 'docx' | 'plain';

const TYPE_TO_KIND: Readonly<Record<string, ReaderKind>> = {
  'application/pdf': 'pdf',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'text/plain': 'plain',
  'text/csv': 'plain',
};

export interface DocumentExtractorOptions {
  readonly log?: DocExtractLog;
  readonly timeoutMs?: number;
  readonly charsPerDocument?: number;
  readonly maxInputBytes?: number;
  /** A millisecond clock for the log (injectable for tests). */
  readonly now?: () => number;
  /** Replace a reader (tests only). */
  readonly readers?: Partial<Record<ReaderKind, DocumentReader>>;
}

export function createDocumentTextExtractor(options: DocumentExtractorOptions = {}): DocumentTextExtractor {
  const timeoutMs = options.timeoutMs ?? DOCUMENT_LIMITS.timeoutMs;
  const charLimit = options.charsPerDocument ?? DOCUMENT_LIMITS.charsPerDocument;
  const maxBytes = options.maxInputBytes ?? DOCUMENT_LIMITS.maxInputBytes;
  const now = options.now ?? (() => performance.now());
  const readers: Record<ReaderKind, DocumentReader> = {
    xlsx: readXlsx,
    pdf: readPdf,
    docx: readDocx,
    plain: readPlain,
    ...options.readers,
  };

  async function run(input: DocumentTextInput, contentType: string): Promise<DocumentTextResult> {
    const kind = TYPE_TO_KIND[contentType];
    if (kind === undefined) return { ok: false, outcome: 'unsupportedType' };
    if (input.bytes.length > maxBytes) return { ok: false, outcome: 'tooLarge' };
    const budget = input.remainingBudgetChars;
    if (budget !== undefined && budget <= 0) return { ok: false, outcome: 'overBudget' };
    const limitChars = Math.min(charLimit, budget ?? charLimit);

    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new OutcomeError('timeout')), timeoutMs);
    });
    try {
      return await Promise.race([readers[kind](input.bytes, { profile: input.profile, limitChars }), timeout]);
    } catch (err) {
      const outcome: DocumentOutcome = err instanceof OutcomeError ? err.outcome : 'corrupt';
      return { ok: false, outcome };
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    async extract(input) {
      const started = now();
      const contentType = (input.contentType.split(';')[0] ?? '').trim().toLowerCase();
      let result: DocumentTextResult;
      try {
        result = await run(input, contentType);
      } catch {
        result = { ok: false, outcome: 'corrupt' };
      }
      try {
        options.log?.record({
          kind: 'docExtract',
          ...(input.attachmentId === undefined ? {} : { attachmentId: input.attachmentId }),
          ...(input.documentKindId === undefined ? {} : { documentKindId: input.documentKindId }),
          contentType,
          bytes: input.bytes.length,
          chars: result.ok ? result.chars : 0,
          truncated: result.ok ? result.truncated : false,
          outcome: result.ok ? 'ok' : result.outcome,
          ms: Math.max(0, Math.round(now() - started)),
        });
      } catch {
        // Logging never breaks extraction.
      }
      return result;
    },
  };
}
