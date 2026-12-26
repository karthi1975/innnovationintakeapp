// Text for the PDF's standard font (Helvetica). That font has the letters of Western European writing (Latin-1) and a few signs (curly quotes, dashes,
// the euro, the bullet). Anything else would be drawn as a wrong character, so it is written as the nearest plain text instead: "≥" as ">=",
// a Polish "ł" as "l". Names that stay inside the font (José, Müller, Núñez, Ångström) are never changed.

/** The signs outside Latin-1 that the font does have (its Windows-1252 set). */
const IN_FONT = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ');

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
  '\u2009': ' ',
  '\u2002': ' ',
  '\u2003': ' ',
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

const inFont = (ch: string): boolean => {
  const code = ch.codePointAt(0) ?? 0;
  return code <= 0xff || IN_FONT.has(ch);
};

/** The same words, with every letter or sign the standard font lacks written as its nearest plain form ("?" when there is none). */
export function pdfSafeText(text: string): string {
  let out = '';
  for (const ch of text.normalize('NFC')) {
    if (inFont(ch)) {
      out += ch;
      continue;
    }
    const known = SIGNS[ch];
    if (known !== undefined) {
      out += known;
      continue;
    }
    // A letter with a mark the font lacks (č, ő, ş, ř): its plain letter.
    const plain = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    out += plain !== ch && [...plain].every(inFont) ? plain : '?';
  }
  return out;
}

/** Every string in a document definition (content, header, footer, title), written for the font. Keys, numbers and functions are left as they are. */
export function pdfSafe<T>(value: T): T {
  if (typeof value === 'string') return pdfSafeText(value) as T;
  if (Array.isArray(value)) return value.map((v) => pdfSafe(v)) as T;
  if (value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, pdfSafe(v)])) as T;
  }
  return value;
}
