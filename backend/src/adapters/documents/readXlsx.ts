// XLSX: the text of the cells, sheet by sheet, read as a stream with the app's own zip and XML readers (`xlsxWorkbook.ts`,
// `xlsxSheet.ts`). Stored values only: a formula is never evaluated. Macros, links and embedded objects are ignored.
import { OutcomeError } from './OutcomeError.ts';
import { TextCollector } from './TextCollector.ts';
import { finish, type DocumentReader } from './readers.ts';
import { rowsOf } from './xlsxSheet.ts';
import { openWorkbook, type Workbook } from './xlsxWorkbook.ts';

export const XLSX_LIMITS = { rowsPerSheet: 2000, genericSheets: 10, genericColumns: 30, genericCellChars: 1000 } as const;

const HECVAT_SHEETS = [
  'start here',
  'organization',
  'product',
  'infrastructure',
  'it accessibility',
  'case-specific',
  'ai',
  'privacy',
];
const HECVAT_ID = /^[A-Z]{4}-\d{2,3}$/;
const FALLBACK = Symbol('fallbackToGeneric');

function columnLetters(n: number): string {
  let s = '';
  for (let c = n; c > 0; c = Math.floor((c - 1) / 26)) s = String.fromCharCode(65 + ((c - 1) % 26)) + s;
  return s;
}

type Mode = 'hecvat4' | 'generic';

function readWorkbook({ sheets, sources }: Workbook, mode: Mode, limitChars: number, withZeros = true): TextCollector | typeof FALLBACK {
  const collector = new TextCollector(limitChars);
  let sheetsSeen = 0;
  let sawStartHere = false;
  let rowsCapped = false;
  for (const { name, part } of sheets) {
    const key = name.trim().toLowerCase();
    const isStart = key === 'start here';
    if (mode === 'hecvat4') {
      if (!HECVAT_SHEETS.includes(key)) continue; // evaluation, analyst and scoring sheets are skipped
    } else {
      sheetsSeen++;
      if (sheetsSeen > XLSX_LIMITS.genericSheets) {
        collector.markTruncated(`read the first ${XLSX_LIMITS.genericSheets} sheets`);
        break;
      }
    }
    let versionOk = false;
    for (const row of rowsOf(part, sources)) {
      if (row.number > XLSX_LIMITS.rowsPerSheet) {
        rowsCapped = true;
        break;
      }
      const text = (column: number): string => row.cells.get(column)?.replace(/\s+/g, ' ') ?? '';
      if (mode === 'hecvat4') {
        if (isStart && !versionOk && row.number <= 20) versionOk = [...row.cells.values()].some((t) => t.includes('Version 4.'));
        const id = row.cells.get(1) ?? '';
        if (!HECVAT_ID.test(id)) continue;
        const cols = [id, text(2), text(3), text(4)];
        while (cols.length > 1 && cols[cols.length - 1] === '') cols.pop();
        if (!collector.add(cols.join(' | '), `rows up to ${name}!B${row.number}`)) return collector;
      } else {
        for (let c = 1; c <= XLSX_LIMITS.genericColumns && row.cells.size > 0; c++) {
          const t = text(c).slice(0, XLSX_LIMITS.genericCellChars);
          if (t === '' || (!withZeros && row.zeros.has(c))) continue;
          const addr = `${name}!${columnLetters(c)}${row.number}`;
          if (!collector.add(`${addr}: ${t}`, `rows up to ${addr}`)) return collector;
        }
      }
    }
    if (mode === 'hecvat4' && isStart) {
      sawStartHere = true;
      if (!versionOk) return FALLBACK;
    }
  }
  if (mode === 'hecvat4' && !sawStartHere) return FALLBACK;
  if (rowsCapped && !collector.truncated) {
    collector.markTruncated(`read the first ${XLSX_LIMITS.rowsPerSheet} rows of each sheet`);
  }
  return collector;
}

/**
 * A sheet can hold thousands of formulas that give 0. When the text does not fit with them, they are left out, so that they never take the
 * place of words that come later; the note says so. A HECVAT answer of 0 always stays.
 */
function readGeneral(book: Workbook, limitChars: number, notes: string[]): TextCollector | typeof FALLBACK {
  const all = readWorkbook(book, 'generic', limitChars);
  if (all === FALLBACK || !all.full) return all;
  const without = readWorkbook(book, 'generic', limitChars, false);
  if (without === FALLBACK || without.text === all.text || without.text.trim() === '') return all;
  notes.push('Formulas that give 0 were left out, because the text did not fit with them.');
  return without;
}

export const readXlsx: DocumentReader = async (input, ctx) => {
  try {
    const book = openWorkbook(input);
    const notes: string[] = [];
    let result = ctx.profile === 'generic' ? readGeneral(book, ctx.limitChars, notes) : readWorkbook(book, ctx.profile, ctx.limitChars);
    if (result === FALLBACK) {
      notes.push('This is not a HECVAT 4.x workbook, so it was read as a general spreadsheet.');
      result = readGeneral(book, ctx.limitChars, notes);
    }
    if (result === FALLBACK) throw new OutcomeError('corrupt');
    if (result.text.trim() === '') throw new OutcomeError('noText');
    return finish(result, notes);
  } catch (err) {
    if (err instanceof OutcomeError) throw err;
    throw new OutcomeError('corrupt');
  }
};
