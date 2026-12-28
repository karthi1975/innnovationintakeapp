/**
 * "a" or "an" before a request type's label, by the sound of its first word: "an Innovation", "an EDW" (spelled
 * out as letters, so "ee"), "an AI", "a Security". Two small rules cover the labels in use: a vowel letter starts
 * "an", except words said "yoo" or "wun"; a short all-capitals word (an acronym said letter by letter) starts "an"
 * when its first letter is named with a vowel sound (F, H, L, M, N, R, S, X).
 */
export function withArticle(label: string): string {
  const first = label.trim().split(/\s+/)[0] ?? '';
  const acronym = /^[A-Z]{2,5}$/.test(first);
  const an = acronym ? /^[AEIOUFHLMNRSX]/.test(first) : /^[aeiou]/i.test(first) && !/^(uni|use|usu|eu|one)/i.test(first);
  return `${an ? 'an' : 'a'} ${label}`;
}

/** "Start an Innovation request", "Start an IT request": a label that already ends in "request" does not get the word twice. */
export const startRequestWords = (label: string): string => `Start ${withArticle(label.trim())}${/\brequest$/i.test(label.trim()) ? '' : ' request'}`;
