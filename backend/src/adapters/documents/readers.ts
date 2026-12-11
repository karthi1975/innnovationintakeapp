// Shared reader types.
import type { ExtractedDocumentText, ExtractionProfile } from '@intake/shared/ports/documents';
import type { TextCollector } from './TextCollector.ts';

export interface ReadContext {
  readonly profile: ExtractionProfile;
  /** Maximum characters this document may add. */
  readonly limitChars: number;
}

/** A reader returns text or throws `OutcomeError`; anything else it throws is treated as `corrupt`. */
export type DocumentReader = (bytes: Uint8Array, ctx: ReadContext) => Promise<ExtractedDocumentText>;

export function finish(collector: TextCollector, notes: readonly string[] = []): ExtractedDocumentText {
  const text = collector.text;
  const locator = collector.locator;
  return {
    ok: true,
    text,
    chars: text.length,
    truncated: collector.truncated,
    ...(locator === undefined ? {} : { truncationLocator: locator }),
    notes,
  };
}
