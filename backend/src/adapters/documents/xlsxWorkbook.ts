// The parts of an XLSX file the reader needs: the sheets with their names, the shared text and which formats are dates. All else (macros,
// links, embedded objects) is never unpacked.
import { OutcomeError } from './OutcomeError.ts';
import { countsFrom1904, styleKinds } from './xlsxDates.ts';
import { decodedAgain, type CellSources } from './xlsxSheet.ts';
import { XmlScanner } from './xmlScanner.ts';
import { ZIP_LIMITS, guardZipContainer, readZipEntry } from './zipGuard.ts';

/** A larger styles part is not read: the text still is, with dates as the numbers the cells hold. */
export const MAX_STYLES_BYTES = 20 * 1024 * 1024;

export interface Workbook {
  /** In the order of their file numbers. */
  readonly sheets: readonly { readonly name: string; readonly part: Buffer }[];
  readonly sources: CellSources;
}

/** The attributes of every element with this name in the part, which must be whole and have this root. */
function elements<K extends string>(part: Buffer, root: string, element: string, attributes: readonly K[]): Partial<Record<K, string>>[] {
  const xml = new XmlScanner(part);
  const found: Partial<Record<K, string>>[] = [];
  if (xml.next() !== 'open' || xml.name !== root) throw new OutcomeError('corrupt');
  let depth = 1;
  for (let token = xml.next(); token !== 'end'; token = xml.next()) {
    if (token === 'close') depth--;
    if (token !== 'open') continue;
    depth++;
    if (xml.name !== element) continue;
    const one: Partial<Record<K, string>> = {};
    for (const a of attributes) {
      const value = xml.attribute(a);
      if (value !== undefined) one[a] = value;
    }
    found.push(one);
  }
  if (depth !== 0) throw new OutcomeError('corrupt');
  return found;
}

/** The shared texts by number. A text in runs is joined; the reading aid beside an East Asian text in runs is left out. */
export function sharedStrings(part: Buffer): string[] {
  const xml = new XmlScanner(part);
  const strings: string[] = [];
  let runs: string | undefined;
  let text = '';
  for (let token = xml.next(); token !== 'end'; token = xml.next()) {
    if (token === 'text') text += xml.text;
    else if (token === 'open') {
      if (xml.name === 'si') runs = undefined;
      if (xml.name === 'si' || xml.name === 't') text = '';
    } else if (xml.name === 'r') {
      runs = (runs ?? '') + text;
      text = '';
    } else if (xml.name === 'si') {
      strings.push((runs ?? text).trim());
      runs = undefined;
      text = '';
    }
  }
  return strings;
}

export function openWorkbook(bytes: Uint8Array): Workbook {
  const entries = guardZipContainer(bytes);
  const budget = { left: ZIP_LIMITS.maxUncompressedBytes };
  const read = (name: string): Buffer | undefined => {
    const entry = entries.find((e) => e.name === name);
    return entry && readZipEntry(bytes, entry, budget);
  };
  const numbers = entries.flatMap((e) => /^xl\/worksheets\/sheet(\d+)\.xml$/.exec(e.name)?.[1] ?? []).sort((a, b) => Number(a) - Number(b));
  const relations = read('xl/_rels/workbook.xml.rels');
  const workbook = read('xl/workbook.xml');
  if (workbook === undefined || relations === undefined || numbers.length === 0) throw new OutcomeError('corrupt');
  // Reversed, so the first of two with the same key counts.
  const idOf = new Map(
    elements(relations, 'Relationships', 'Relationship', ['Id', 'Target'])
      .reverse()
      .map((l) => [l.Target, l.Id]),
  );
  const listed = new Map(
    elements(workbook, 'workbook', 'sheet', ['name', 'r:id'])
      .reverse()
      .map((s) => [s['r:id'], s.name]),
  );
  const nameOf = (n: string): string => {
    const id = idOf.get(`worksheets/sheet${n}.xml`);
    const name = id === undefined ? undefined : listed.get(id);
    return name === undefined ? `Sheet${n}` : decodedAgain(name);
  };
  const shared = read('xl/sharedStrings.xml');
  const strings = shared === undefined ? [] : sharedStrings(shared);
  const sheets = numbers.map((n) => ({ name: nameOf(n), part: read(`xl/worksheets/sheet${n}.xml`)! }));
  // Read last, so it never takes from what the sheets may use; a styles part that cannot be read costs the dates, not the document.
  let kinds: CellSources['kinds'] = [];
  const styles = entries.find((e) => e.name === 'xl/styles.xml');
  if (styles !== undefined && styles.uncompressedSize <= MAX_STYLES_BYTES) {
    try {
      kinds = styleKinds(readZipEntry(bytes, styles, budget).toString('utf8'));
    } catch {
      kinds = [];
    }
  }
  return { sheets, sources: { strings, kinds, from1904: countsFrom1904(workbook.toString('utf8')) } };
}
