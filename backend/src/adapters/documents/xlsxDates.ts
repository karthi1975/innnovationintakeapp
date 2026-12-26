// Dates in a spreadsheet. A cell holds a number of days; only its number format says "this is a date". The styles part of a workbook can
// be large and is untrusted, so only the formats are taken from it, and the spreadsheet library is given a small part written here: one
// style for each style of the file, with a mark for the four kinds below and nothing else.
export type FormatKind = 'date' | 'dateTime' | 'time' | 'elapsed';

/** The marks. Not real format codes, and without a letter the library itself takes for a date, so it leaves the number alone. */
const MARKS: Readonly<Record<FormatKind, string>> = { date: 'D', dateTime: 'DT', time: 'T', elapsed: 'E' };
const KIND_OF_MARK = new Map(Object.entries(MARKS).map(([kind, mark]) => [mark, kind as FormatKind]));
export const kindOfMark = (numFmt: string | undefined): FormatKind | undefined => (numFmt === undefined ? undefined : KIND_OF_MARK.get(numFmt));

/** The formats every spreadsheet program has by number, without writing them in the file. 27 to 36 and 50 to 58 are East Asian dates. */
function builtInKind(id: number): FormatKind | undefined {
  if (id === 22) return 'dateTime';
  if ((id >= 18 && id <= 21) || id === 32 || id === 33) return 'time';
  if (id >= 45 && id <= 47) return 'elapsed';
  if ((id >= 14 && id <= 17) || (id >= 27 && id <= 36) || (id >= 50 && id <= 58)) return 'date';
  return undefined;
}

/** What a format code shows. A code with a digit placeholder shows a number, whatever letters stand beside it. */
export function formatKindOf(code: string): FormatKind | undefined {
  const plain = code.replace(/"[^"]*"/g, '').replace(/[\\_*]./g, '');
  const elapsed = /\[(h+|m+|s+)\]/i.test(plain);
  const first = plain
    .replace(/\[[^\]]*\]/g, '')
    .split(';')[0]!
    .replace(/s\.0+/gi, 's');
  if (/[0#?]/.test(first)) return undefined;
  if (elapsed) return 'elapsed';
  const time = /[hs]/i.test(first);
  if (/[yd]/i.test(first) || (!time && /m/i.test(first))) return time ? 'dateTime' : 'date';
  return time ? 'time' : undefined;
}

/** Bounds on what is read. Excel itself allows 255 characters in a format, about 250 formats and 65,490 styles; the rest stay numbers. */
export const STYLE_LIMITS = { tagChars: 2000, formatChars: 255, formats: 5000, styles: 65_536 } as const;

const attribute = (tag: string, name: string): string | undefined =>
  new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`)
    .exec(tag)
    ?.slice(1)
    .find((v) => v !== undefined);
const decoded = (text: string): string =>
  text
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

/**
 * The first `most` opening tags with this name, or undefined when one of them has no end within `tagChars`: such a part is not from a
 * spreadsheet program, and leaving a tag out would give every later style the wrong number. The text is untrusted and can be 20 MB, so
 * each pattern here looks at a bounded piece from each start: the work grows with the length of the text and no faster.
 */
function tagsNamed(name: string, source: string, most: number): string[] | undefined {
  const tags: string[] = [];
  for (const { index } of source.matchAll(new RegExp(`<(?:\\w{1,20}:)?${name}(?=[\\s/>])`, 'g'))) {
    if (tags.length >= most) break;
    const tag = /^<[^<>]*>/.exec(source.slice(index, index + STYLE_LIMITS.tagChars))?.[0];
    if (tag === undefined) return undefined;
    tags.push(tag);
  }
  return tags;
}

/** What each style of the file shows, by its number; empty when that cannot be told. */
function styleKinds(source: string): (FormatKind | undefined)[] {
  const from = source.search(/<(?:\w{1,20}:)?cellXfs[\s>]/);
  const to = source.search(/<\/(?:\w{1,20}:)?cellXfs\s{0,20}>/);
  if (from < 0 || to < from) return [];
  const formats = tagsNamed('numFmt', source, STYLE_LIMITS.formats);
  const styles = tagsNamed('xf', source.slice(from, to), STYLE_LIMITS.styles);
  if (formats === undefined || styles === undefined) return [];
  const custom = new Map<number, FormatKind | undefined>();
  for (const tag of formats) {
    const code = decoded(attribute(tag, 'formatCode') ?? '');
    custom.set(Number(attribute(tag, 'numFmtId')), code.length > STYLE_LIMITS.formatChars ? undefined : formatKindOf(code));
  }
  return styles.map((tag) => {
    const id = Number(attribute(tag, 'numFmtId') ?? 0);
    return custom.has(id) ? custom.get(id) : builtInKind(id);
  });
}

/** The small styles part: `source` is the file's own, or undefined when there is none that can be read. */
export function dateStyles(source: string | undefined): string {
  const kinds = source === undefined ? [] : styleKinds(source);
  const ids = Object.keys(MARKS) as FormatKind[];
  const formats = ids.map((k, i) => `<numFmt numFmtId="${200 + i}" formatCode="${MARKS[k]}"/>`).join('');
  const styles = (kinds.length > 0 ? kinds : [undefined]).map((k) => `<xf numFmtId="${k === undefined ? 0 : 200 + ids.indexOf(k)}"/>`).join('');
  return `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="${ids.length}">${formats}</numFmts><cellXfs count="${Math.max(kinds.length, 1)}">${styles}</cellXfs></styleSheet>`;
}

/** True when the workbook counts its days from 1904 (old Mac files). */
export function countsFrom1904(workbook: string): boolean {
  const flag = attribute(tagsNamed('workbookPr', workbook, 1)?.[0] ?? '', 'date1904');
  return flag === '1' || flag === 'true';
}

const LAST_DAY = 2_958_465; // 9999-12-31
const DAY_SECONDS = 86_400;
const two = (n: number): string => String(n).padStart(2, '0');
const clock = (hours: string, seconds: number): string => `${hours}:${two(Math.floor(seconds / 60) % 60)}${seconds % 60 === 0 ? '' : `:${two(seconds % 60)}`}`;

/** `2026-03-04`, `2026-03-04 14:30`, `14:30` or hours and minutes passed. A number that is no date in Excel either stays a number. */
export function dateText(value: number, kind: FormatKind, from1904: boolean): string {
  if (!(value >= 0 && value <= LAST_DAY)) return String(value);
  const seconds = Math.round(value * DAY_SECONDS);
  if (kind === 'elapsed') return clock(String(Math.floor(seconds / 3600)), seconds);
  const time = clock(two(Math.floor((seconds % DAY_SECONDS) / 3600)), seconds);
  if (kind === 'time') return time;
  if (value < 1 && !from1904) return value === 0 ? String(value) : time;
  // Excel counts a 29 February 1900 that never was, so the days before it are one further from the epoch.
  const days = Math.floor(seconds / DAY_SECONDS) + (from1904 ? 1462 : value < 60 ? 1 : 0);
  const day = new Date(Date.UTC(1899, 11, 30) + days * DAY_SECONDS * 1000).toISOString().slice(0, 10);
  return kind === 'dateTime' ? `${day} ${time}` : day;
}
