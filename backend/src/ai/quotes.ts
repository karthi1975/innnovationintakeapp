// Quote verification: a suggestion is kept only when the quote it cites really is in the person's own text.

/** Shortest quote accepted (characters, after normalising). Shorter ones match almost anything. */
export const MIN_QUOTE_LENGTH = 3;

/** Lower-case, straight quotes, single spaces. The same function is applied to the quote and the source. */
export function normalizeText(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/[‘’‛]/g, "'")
    .replace(/[“”‟]/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** True when `quote`, once normalised, is a contiguous part of `source`, once normalised. */
export function quoteIsIn(quote: string, source: string): boolean {
  const q = normalizeText(quote);
  return q.length >= MIN_QUOTE_LENGTH && normalizeText(source).includes(q);
}
