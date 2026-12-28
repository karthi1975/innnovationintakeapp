/**
 * Finding a sponsor by typed words: the one place where the search text is folded, for the requester's field and the administrator's list.
 * Only for finding: how a sponsor is stored, shown, compared for a duplicate or matched to an AI reply does not use it.
 */
import type { SponsorOptionDto } from '@intake/shared/api/sponsors';

/** Lower-case letters that Unicode does not take apart into a plain letter and a mark, as people type them without the special key. */
const PLAIN: Readonly<Record<string, string>> = { ł: 'l', ø: 'o', đ: 'd', ð: 'd', ħ: 'h', ı: 'i', ŧ: 't', ß: 'ss', æ: 'ae', œ: 'oe', þ: 'th' };
const SPECIAL = new RegExp(`[${Object.keys(PLAIN).join('')}]`, 'g');

/** Lower case, no accents, plain letters: "Łukasz Wójcik" is "lukasz wojcik". Letters of other alphabets stay as they are. */
export const foldForSearch = (text: string): string =>
  text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(SPECIAL, (c) => PLAIN[c] ?? c)
    .normalize('NFC');

/** Whether the typed words are in the name, title, department or email. Nothing typed finds everybody. */
export function sponsorMatches(s: Pick<SponsorOptionDto, 'name' | 'title' | 'department' | 'email'>, typed: string): boolean {
  const words = foldForSearch(typed.trim());
  return [s.name, s.title, s.department, s.email].some((part) => foldForSearch(part).includes(words));
}
