// A date in a spreadsheet is stored as a number of days; only the cell's format says it is a date. The text must hold the date, not the number.
import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { createDocumentTextExtractor } from './createDocumentTextExtractor.ts';
import { countsFrom1904, dateStyles, dateText, formatKindOf, STYLE_LIMITS } from './xlsxDates.ts';
import { rebuildZip } from './zipGuard.ts';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

async function textOf(profile: 'generic' | 'hecvat4', sheets: Record<string, [unknown, string?][][]>, date1904 = false): Promise<string[]> {
  const book = new ExcelJS.Workbook();
  book.properties.date1904 = date1904;
  for (const [name, rows] of Object.entries(sheets)) {
    const sheet = book.addWorksheet(name);
    rows.forEach((cells, r) =>
      cells.forEach(([value, numFmt], c) => {
        const cell = sheet.getCell(r + 1, c + 1);
        cell.value = value as ExcelJS.CellValue;
        if (numFmt !== undefined) cell.numFmt = numFmt;
      }),
    );
  }
  const bytes = new Uint8Array(await book.xlsx.writeBuffer());
  const r = await createDocumentTextExtractor().extract({ bytes, contentType: XLSX, profile });
  if (!r.ok) throw new Error(r.outcome);
  return r.text.split('\n');
}

describe('dates in a spreadsheet', () => {
  it('are read as dates in a general spreadsheet, typed or computed, and numbers stay numbers', async () => {
    const rows: [unknown, string?][][] = [
      [[46085, 'mm-dd-yy']],
      [[46085.5, 'd mmm yyyy h:mm']],
      [[{ formula: 'A1+30', result: 46115 }, 'yyyy\\-mm\\-dd']],
      [[0.375, 'h:mm AM/PM']],
      [[1.25, '[h]:mm']],
      [[46085]],
      [[46085, '#,##0.00 "days"']],
      [[46085, '#,##0\\d;[Red]-#,##0\\d']],
    ];
    expect(await textOf('generic', { Plan: rows })).toEqual([
      'Plan!A1: 2026-03-04',
      'Plan!A2: 2026-03-04 12:00',
      'Plan!A3: 2026-04-03',
      'Plan!A4: 09:00',
      'Plan!A5: 30:00',
      'Plan!A6: 46085',
      'Plan!A7: 46085',
      'Plan!A8: 46085',
    ]);
  });

  it('are read as dates in a HECVAT answer', async () => {
    const rows: [unknown, string?][][] = [[['DOCU-01'], ['When was the last audit?'], [46085, 'mm-dd-yy']]];
    expect(await textOf('hecvat4', { 'START HERE': [[['Version 4.16']]], Organization: rows })).toEqual(['DOCU-01 | When was the last audit? | 2026-03-04']);
  });

  it('count from 1904 when the workbook says so', async () => {
    expect(await textOf('generic', { Plan: [[[46085 - 1462, 'mm-dd-yy']]] }, true)).toEqual(['Plan!A1: 2026-03-04']);
  });
});

describe('formatKindOf', () => {
  it.each([
    ['m/d/yyyy', 'date'],
    ['[$-409]mmmm d, yyyy;@', 'date'],
    ['mmm-yy', 'date'],
    ['yyyy-mm-dd hh:mm:ss.000', 'dateTime'],
    ['h:mm:ss', 'time'],
    ['[mm]:ss', 'elapsed'],
    ['General', undefined],
    ['0.00E+00', undefined],
    ['0.00 USD', undefined],
    ['_-* #,##0.00\\ "kr"_-', undefined],
    ['[Red]0', undefined],
    ['@', undefined],
  ])('%s is %s', (code, kind) => expect(formatKindOf(code)).toBe(kind));
});

describe('dateText', () => {
  it('leaves a number that is no date as it is', () => {
    for (const n of [-1, 0, 2_958_466, 1e300]) expect(dateText(n, 'date', false)).toBe(String(n));
  });
  it('knows the first days of 1900, a time without a day, and seconds', () => {
    expect(dateText(1, 'date', false)).toBe('1900-01-01');
    expect(dateText(61, 'date', false)).toBe('1900-03-01');
    expect(dateText(0.5, 'dateTime', false)).toBe('12:00');
    expect(dateText(46085 + 1 / 86400, 'dateTime', false)).toBe('2026-03-04 00:00:01');
    expect(dateText(46085.9999999, 'dateTime', false)).toBe('2026-03-05 00:00');
  });
});

describe('a styles part made to waste time', () => {
  const SIZE = 20 * 1024 * 1024 - 200;
  const fill = (piece: string): string => piece.repeat(Math.floor(SIZE / piece.length));
  const inStyles = (text: string): string => `<styleSheet><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/>${text}</cellXfs></styleSheet>`;
  const NS = 'http://schemas.openxmlformats.org';
  const bookWith = (styles: string): Uint8Array =>
    rebuildZip(
      Object.entries({
        'xl/workbook.xml': `<workbook xmlns="${NS}/spreadsheetml/2006/main" xmlns:r="${NS}/officeDocument/2006/relationships"><sheets><sheet name="Plan" sheetId="1" r:id="rId1"/></sheets></workbook>`,
        'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="rId1" Type="${NS}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
        'xl/worksheets/sheet1.xml': `<worksheet xmlns="${NS}/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Go live</t></is></c><c r="B1" s="1"><v>46085</v></c></row></sheetData></worksheet>`,
        'xl/styles.xml': styles,
      }).map(([name, data]) => ({ name, data: Buffer.from(data) })),
    );

  it.each([
    ['<numFmt '],
    ['<xf '],
    ['<numFmt numFmtId="'],
    ['<xf numFmtId ='],
    ['<cellXfs'],
    ['</cellXfs '],
    ['<aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'],
    ['a'],
    [' '],
    ['<xf/>'],
    ['<numFmt numFmtId="200" formatCode="[[[[[["/>'],
  ])('20 MB of %j takes well under a second', (piece) => {
    const text = fill(piece);
    const workbook = text.replaceAll('numFmt', 'workbookPr');
    for (const read of [() => dateStyles(text), () => dateStyles(inStyles(text)), () => countsFrom1904(workbook)]) {
      const start = performance.now();
      read();
      expect(performance.now() - start).toBeLessThan(900);
    }
  });

  it.each([['<numFmt '], ['<xf ']])('the sheet is still read with 20 MB of %j, its date as a number', async (piece) => {
    const start = performance.now();
    const r = await createDocumentTextExtractor().extract({ bytes: bookWith(inStyles(fill(piece))), contentType: XLSX, profile: 'generic' });
    expect(performance.now() - start).toBeLessThan(3000);
    expect(r).toMatchObject({ ok: true, text: 'Plan!A1: Go live\nPlan!B1: 46085' });
  });

  it('the same small workbook without the filler has the date, also when a style has no attributes', async () => {
    const read = async (styles: string) => createDocumentTextExtractor().extract({ bytes: bookWith(styles), contentType: XLSX, profile: 'generic' });
    expect(await read(inStyles(''))).toMatchObject({ text: 'Plan!A1: Go live\nPlan!B1: 2026-03-04' });
    expect(dateStyles('<cellXfs><xf/><xf numFmtId="14"/></cellXfs>')).toMatch(/<cellXfs count="2"><xf numFmtId="0"\/><xf numFmtId="200"\/>/);
  });

  it('takes no more styles than a spreadsheet program can write', () => {
    expect(dateStyles(inStyles('<xf numFmtId="14"/>'.repeat(STYLE_LIMITS.styles + 10)))).toContain(`<cellXfs count="${STYLE_LIMITS.styles}">`);
  });
});
