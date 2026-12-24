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
import type { DocumentReader } from './readers.ts';
import { runInChild } from './runInChild.ts';

export const DOCUMENT_LIMITS = {
  charsPerDocument: 40_000,
  timeoutMs: 15_000,
  maxInputBytes: 25 * 1024 * 1024,
  /** The most resident memory a reader process may have; a file that needs more ends it, the outcome is `tooLarge` and the server goes on. */
  memoryLimitMb: 384,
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
  readonly memoryLimitMb?: number;
  /** The longest a file waits for its turn (readers run one at a time). Default four time limits. */
  readonly maxWaitMs?: number;
  /** Most files waiting for their turn at once. Default 8. */
  readonly maxWaiting?: number;
  /** Most places one person has at once, running and waiting (default 2). Needs `requestedBy` on the input. */
  readonly maxPerHolder?: number;
  /** Another child script (tests only). */
  readonly childUrl?: URL;
  /** A millisecond clock for the log (injectable for tests). */
  readonly now?: () => number;
  /** Replace a reader: it then runs in this thread, with only the time limit (tests only). */
  readonly readers?: Partial<Record<ReaderKind, DocumentReader>>;
}

export function createDocumentTextExtractor(options: DocumentExtractorOptions = {}): DocumentTextExtractor {
  const timeoutMs = options.timeoutMs ?? DOCUMENT_LIMITS.timeoutMs;
  const charLimit = options.charsPerDocument ?? DOCUMENT_LIMITS.charsPerDocument;
  const maxBytes = options.maxInputBytes ?? DOCUMENT_LIMITS.maxInputBytes;
  const now = options.now ?? (() => performance.now());
  const memoryLimitMb = options.memoryLimitMb ?? DOCUMENT_LIMITS.memoryLimitMb;
  const readers = options.readers ?? {};

  async function run(input: DocumentTextInput, contentType: string): Promise<DocumentTextResult> {
    const kind = TYPE_TO_KIND[contentType];
    if (kind === undefined) return { ok: false, outcome: 'unsupportedType' };
    if (input.bytes.length > maxBytes) return { ok: false, outcome: 'tooLarge' };
    const budget = input.remainingBudgetChars;
    if (budget !== undefined && budget <= 0) return { ok: false, outcome: 'overBudget' };
    const limitChars = Math.min(charLimit, budget ?? charLimit);

    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const ctx = { profile: input.profile, limitChars };
      const replaced = readers[kind];
      // The real readers run in a child process: a parser stuck in synchronous work, or one that needs too much memory, is stopped there.
      if (replaced === undefined) {
        return await runInChild({
          kind,
          bytes: input.bytes,
          ctx,
          timeoutMs,
          memoryLimitMb,
          ...(options.maxWaitMs !== undefined ? { maxWaitMs: options.maxWaitMs } : {}),
          ...(options.maxWaiting !== undefined ? { maxWaiting: options.maxWaiting } : {}),
          ...(options.maxPerHolder !== undefined ? { maxPerHolder: options.maxPerHolder } : {}),
          ...(input.requestedBy !== undefined ? { holder: input.requestedBy } : {}),
          ...(options.childUrl ? { childUrl: options.childUrl } : {}),
        });
      }
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new OutcomeError('timeout')), timeoutMs);
      });
      return await Promise.race([replaced(input.bytes, ctx), timeout]);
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
