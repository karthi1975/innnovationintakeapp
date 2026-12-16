// Text normalisation for the retrieval layer (ARCH-ai-assistance §2.0.1).
// Must stay identical to `normalizeText` in backend/src/ai/quotes.ts; a backend test proves it.

/** NFKC, straight quotes, collapsed spaces, trimmed, lower case. */
export function normalize(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/[‘’‛]/g, "'")
    .replace(/[“”‟]/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}
