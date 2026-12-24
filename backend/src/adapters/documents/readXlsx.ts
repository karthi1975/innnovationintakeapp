// XLSX: exceljs in streaming mode, so only cells that really exist are visited (the HECVAT AI sheet reports
// 1 048 576 rows) and sheet-level extras such as data validations are never expanded. Cached cell values only:
// a formula contributes its stored result and is never evaluated. Macros, links and embedded objects are ignored.
import { Readable } from 'node:stream';
import ExcelJS from 'exceljs';
import { OutcomeError } from './OutcomeError.ts';
import { TextCollector } from './TextCollector.ts';
import { finish, type DocumentReader } from './readers.ts';
import { ZIP_LIMITS, guardZipContainer, readZipEntry, rebuildZip } from './zipGuard.ts';

export const XLSX_LIMITS = {
  rowsPerSheet: 2000,
  genericSheets: 10,
  genericColumns: 30,
  genericCellChars: 1000,
} as const;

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

/** The visible text of a cell value: the cached result of a formula, never a recalculation. */
export function cellText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') return String(value);
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'object') {
    const v = value as Record<string, unknown>;
    if ('result' in v) return cellText(v.result);
    if ('formula' in v || 'sharedFormula' in v) return '';
    if ('error' in v) return '';
    if (Array.isArray(v.richText)) {
      return v.richText.map((r: { text?: unknown }) => (typeof r.text === 'string' ? r.text : '')).join('').trim();
    }
    if (typeof v.text === 'string') return v.text.trim();
  }
  return '';
}

function columnLetters(n: number): string {
  let s = '';
  for (let c = n; c > 0; c = Math.floor((c - 1) / 26)) s = String.fromCharCode(65 + ((c - 1) % 26)) + s;
  return s;
}

type Mode = 'hecvat4' | 'generic';

async function readWorkbook(bytes: Uint8Array, mode: Mode, limitChars: number): Promise<TextCollector | typeof FALLBACK> {
  const collector = new TextCollector(limitChars);
  const reader = new ExcelJS.stream.xlsx.WorkbookReader(Readable.from([Buffer.from(bytes)]), {
    sharedStrings: 'cache',
    hyperlinks: 'ignore',
    styles: 'ignore',
    worksheets: 'emit',
  });
  let sheetsSeen = 0;
  let sawStartHere = false;
  let rowsCapped = false;
  for await (const sheet of reader) {
    const name: string = (sheet as unknown as { name?: string }).name ?? '';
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
    for await (const row of sheet) {
      if (row.number > XLSX_LIMITS.rowsPerSheet) {
        rowsCapped = true;
        break;
      }
      if (mode === 'hecvat4') {
        if (isStart && !versionOk && row.number <= 20) {
          row.eachCell((cell) => {
            if (cellText(cell.value).includes('Version 4.')) versionOk = true;
          });
        }
        const id = cellText(row.getCell(1).value);
        if (!HECVAT_ID.test(id)) continue;
        const cols = [id, cellText(row.getCell(2).value), cellText(row.getCell(3).value), cellText(row.getCell(4).value)].map((c) =>
          c.replace(/\s+/g, ' '),
        );
        while (cols.length > 1 && cols[cols.length - 1] === '') cols.pop();
        const line = cols.join(' | ');
        if (!collector.add(line, `rows up to ${name}!B${row.number}`)) return collector;
      } else {
        const cells = Math.min(row.cellCount, XLSX_LIMITS.genericColumns);
        for (let c = 1; c <= cells; c++) {
          const t = cellText(row.getCell(c).value).replace(/\s+/g, ' ').slice(0, XLSX_LIMITS.genericCellChars);
          if (t === '') continue;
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

const WORKBOOK_PARTS = ['xl/_rels/workbook.xml.rels', 'xl/workbook.xml', 'xl/sharedStrings.xml'];

/** Keeps only the parts needed to read cell values, shared strings first. Everything else is dropped unread. */
function sanitize(bytes: Uint8Array): Buffer {
  const entries = guardZipContainer(bytes);
  const budget = { left: ZIP_LIMITS.maxUncompressedBytes };
  const byName = new Map(entries.map((e) => [e.name, e]));
  const sheets = entries
    .filter((e) => /^xl\/worksheets\/sheet\d+\.xml$/.test(e.name))
    .sort((a, b) => Number(/(\d+)\.xml$/.exec(a.name)?.[1]) - Number(/(\d+)\.xml$/.exec(b.name)?.[1]));
  if (!byName.has('xl/workbook.xml') || !byName.has('xl/_rels/workbook.xml.rels') || sheets.length === 0) throw new OutcomeError('corrupt');
  const parts = [...WORKBOOK_PARTS.flatMap((n) => byName.get(n) ?? []), ...sheets];
  const rebuilt = parts.map((e) => ({ name: e.name, data: readZipEntry(bytes, e, budget) }));
  // A workbook without shared strings (cells hold their text inline) gets an empty table, placed before the sheets. Without one, the
  // spreadsheet library parks every sheet in a temporary file to wait for strings that never come, and the reader would need to write files.
  if (!byName.has('xl/sharedStrings.xml')) {
    const at = rebuilt.findIndex((p) => p.name.startsWith('xl/worksheets/'));
    rebuilt.splice(at, 0, { name: 'xl/sharedStrings.xml', data: Buffer.from('<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="0" uniqueCount="0"/>') });
  }
  return rebuildZip(rebuilt);
}

export const readXlsx: DocumentReader = async (input, ctx) => {
  try {
    const bytes = sanitize(input);
    let notes: string[] = [];
    let result = await readWorkbook(bytes, ctx.profile, ctx.limitChars);
    if (result === FALLBACK) {
      notes = ['This is not a HECVAT 4.x workbook, so it was read as a general spreadsheet.'];
      result = await readWorkbook(bytes, 'generic', ctx.limitChars);
    }
    if (result === FALLBACK) throw new OutcomeError('corrupt');
    if (result.text.trim() === '') throw new OutcomeError('noText');
    return finish(result, notes);
  } catch (err) {
    if (err instanceof OutcomeError) throw err;
    throw new OutcomeError('corrupt');
  }
};
