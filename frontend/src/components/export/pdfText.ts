// Text for the PDF's font. Whatever the font has prints as typed. A sign it lacks is written as the nearest plain text ("→" as "->"), a letter with a
// mark it lacks as its plain letter ("ł" as "l"), and anything else as "?", so a wrong letter is never drawn. The font is Roboto (pdfCoverage.ts), or
// Helvetica when Roboto could not be loaded.

const SIGNS: Record<string, string> = {
  '≥': '>=',
  '≤': '<=',
  '≠': '!=',
  '≈': '~',
  '→': '->',
  '←': '<-',
  '↔': '<->',
  '⇒': '=>',
  '−': '-',
  '‐': '-',
  '‑': '-',
  '‒': '-',
  '\u202f': ' ',
  '\u2000': ' ',
  '\u2001': ' ',
  '\u2002': ' ',
  '\u2003': ' ',
  '\u2004': ' ',
  '\u2005': ' ',
  '\u2006': ' ',
  '\u2007': ' ',
  '\u2008': ' ',
  '\u2009': ' ',
  '\u200a': ' ',
  '\u205f': ' ',
  '\u3000': ' ',
  '\u2028': '\n',
  '\u2029': '\n',
  '✓': 'yes',
  '✔': 'yes',
  '✗': 'no',
  '✘': 'no',
  ł: 'l',
  Ł: 'L',
  đ: 'd',
  Đ: 'D',
  ħ: 'h',
  Ħ: 'H',
  ı: 'i',
  İ: 'I',
  ŧ: 't',
  Ŧ: 'T',
  œ: 'oe',
  Œ: 'OE',
};

/** Characters that draw nothing: zero-width and joiner characters, direction marks, emoji selectors, the byte order mark. They are dropped. */
const INVISIBLE_RANGES: readonly (readonly [number, number])[] = [
  [0xad, 0xad],
  [0x200b, 0x200f],
  [0x202a, 0x202e],
  [0x2060, 0x2064],
  [0x2066, 0x206f],
  [0xfe00, 0xfe0f],
  [0xfeff, 0xfeff],
];
const isInvisible = (ch: string): boolean => INVISIBLE_RANGES.some(([a, b]) => (ch.codePointAt(0) ?? 0) >= a && (ch.codePointAt(0) ?? 0) <= b);
const BREAKS = new Set(['\n', '\r', '\t']);
const COMBINING = /[\u0300-\u036f]/;
const GREEK = /[\u0370-\u03ff\u1f00-\u1fff]/;

export type Has = (ch: string) => boolean;

/** The same words with every character the font lacks written readably. `onLost` is told about each one that could only become "?". */
export function pdfSafeText(text: string, has: Has, onLost?: () => void): string {
  let out = '';
  for (const ch of text.normalize('NFC')) {
    if (BREAKS.has(ch)) {
      out += ch;
      continue;
    }
    if (isInvisible(ch)) continue;
    if (has(ch)) {
      out += ch;
      continue;
    }
    const known = SIGNS[ch];
    if (known !== undefined) {
      out += known;
      continue;
    }
    // A letter with a mark the font lacks: its plain letter.
    const plain = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (COMBINING.test(ch) && plain === '') {
      // A mark on its own (x with a circumflex has no ready-made letter): the letter prints, the mark cannot.
      onLost?.();
      continue;
    }
    if (plain !== ch && [...plain].every(has)) {
      // A Greek letter loses its breathing or accent mark: that is a loss worth saying; for Latin letters it is the plain letter.
      if (GREEK.test(ch)) onLost?.();
      out += plain;
      continue;
    }
    onLost?.();
    out += '?';
  }
  return out;
}

/** Every string in a document definition (content, header, footer, title) written for the font. Keys, numbers and objects that are not plain are left as they are. */
export function pdfSafe<T>(value: T, has: Has, onLost?: () => void): T {
  if (typeof value === 'string') return pdfSafeText(value, has, onLost) as T;
  if (typeof value === 'function') {
    const call = value as (...a: unknown[]) => unknown;
    // A header or footer is made while the PDF is laid out, after the notice is decided: ask it once now, for page 1 of 1, so a lost character is known.
    if (onLost) {
      try {
        pdfSafe(call(1, 1, { width: 612, height: 792, orientation: 'portrait' }), has, onLost);
      } catch {
        // a footer that cannot be asked early is simply used as it is
      }
    }
    return ((...args: unknown[]) => pdfSafe(call(...args), has)) as T;
  }
  if (Array.isArray(value)) return value.map((v) => pdfSafe(v, has, onLost)) as T;
  if (value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, pdfSafe(v, has, onLost)])) as T;
  }
  return value;
}
