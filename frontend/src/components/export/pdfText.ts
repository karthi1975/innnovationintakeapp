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

export type Has = (ch: string) => boolean;

/** The same words with every character the font lacks written readably. `onLost` is told about each one that could only become "?". */
export function pdfSafeText(text: string, has: Has, onLost?: () => void): string {
  let out = '';
  for (const ch of text.normalize('NFC')) {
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
    if (plain !== ch && [...plain].every(has)) {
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
  if (typeof value === 'function') return ((...args: unknown[]) => pdfSafe((value as (...a: unknown[]) => unknown)(...args), has)) as T;
  if (Array.isArray(value)) return value.map((v) => pdfSafe(v, has, onLost)) as T;
  if (value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, pdfSafe(v, has, onLost)])) as T;
  }
  return value;
}
