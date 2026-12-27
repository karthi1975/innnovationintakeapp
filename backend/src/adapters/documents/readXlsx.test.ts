// What the spreadsheet reader makes of a workbook. The expected texts were first checked against the library that read them before
// (exceljs 4.4.0), so this file also pins the ways of that reader that people's results already depend on.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { DocumentTextResult } from '@intake/shared/ports/documents';
import { rawXlsx, type RawWorkbook } from '../../../test/fixtures/documents/rawXlsx.ts';
import { readXlsx } from './readXlsx.ts';

const read = async (book: RawWorkbook, profile: 'generic' | 'hecvat4' = 'generic', limitChars = 40_000): Promise<DocumentTextResult> =>
  readXlsx(rawXlsx(book), { profile, limitChars });
const linesOf = async (book: RawWorkbook): Promise<string[]> => {
  const r = await read(book);
  if (!r.ok) throw new Error(r.outcome);
  return r.text.split('\n');
};
const row = (cells: string, r = 1): string => `<row r="${r}">${cells}</row>`;
const text = (ref: string, t: string): string => `<c r="${ref}" t="inlineStr"><is><t>${t}</t></is></c>`;

describe('the libraries of the server', () => {
  it('no longer hold exceljs or unzipper', () => {
    const root = new URL('../../../../', import.meta.url);
    const lock = JSON.parse(readFileSync(new URL('package-lock.json', root), 'utf8')) as { packages: Record<string, unknown> };
    expect(Object.keys(lock.packages).filter((p) => /(^|\/)(exceljs|unzipper)$/.test(p))).toEqual([]);
    expect(existsSync(new URL('node_modules/unzipper', root))).toBe(false);
  });
});

describe('cell values', () => {
  it('numbers, booleans, errors, text, and nothing', async () => {
    const cells =
      '<c r="A1"><v>12.50</v></c><c r="B1"><v>1E3</v></c><c r="C1" t="b"><v>1</v></c><c r="D1" t="b"><v>0</v></c><c r="E1" t="e"><v>#N/A</v></c>' +
      '<c r="F1" t="str"><v> plain </v></c><c r="G1" t="s"><v>1</v></c><c r="H1" t="s"><v>9</v></c><c r="I1"/><c r="J1" t="n"><v>-3</v></c>';
    expect(await linesOf({ sheets: { S: row(cells) }, shared: '<si><t>zero</t></si><si><t>one</t></si>' })).toEqual([
      'S!A1: 12.5',
      'S!B1: 1000',
      'S!C1: true',
      'S!D1: false',
      'S!F1: plain',
      'S!G1: one',
      'S!J1: -3',
    ]);
  });

  it('a formula gives its stored result and is never calculated', async () => {
    const cells =
      '<c r="A1"><f>1+1</f><v>3</v></c><c r="B1" t="str"><f>X</f><v>said</v></c><c r="C1"><f>NOW()</f></c><c r="D1"><f t="shared" si="0"/><v>7</v></c>' +
      '<c r="E1" t="str"><f t="shared" si="0"/><v>child</v></c><c r="F1" t="e"><f>1/0</f><v>#DIV/0!</v></c>';
    expect(await linesOf({ sheets: { S: row(cells) } })).toEqual(['S!A1: 3', 'S!B1: said', 'S!D1: 7', 'S!E1: child']);
  });

  it('rich text is joined; spaces and line breaks become one space; entities are read once, and twice in text held by the cell', async () => {
    const shared = '<si><r><rPr><b/></rPr><t>Bold</t></r><r><t xml:space="preserve"> and\nnot</t></r></si><si><t>a &lt;b&gt; &amp;amp; &#233;&#x1F600;</t></si>';
    const cells = `<c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c>${text('C1', 'x &amp;amp; y')}`;
    expect(await linesOf({ sheets: { S: row(cells) }, shared })).toEqual(['S!A1: Bold and not', 'S!B1: a <b> &amp; é😀', 'S!C1: x & y']);
  });

  it('merged cells have their text once, at the first cell; empty rows and gaps are skipped', async () => {
    const sheet = `<worksheet><cols><col min="1" max="3" width="9" style="1"/></cols><sheetData>${row(text('A1', 'Title') + '<c r="B1"/>')}<row r="2"/>${row(text('C9', 'far'), 9)}</sheetData><mergeCells><mergeCell ref="A1:B1"/></mergeCells></worksheet>`;
    expect(await linesOf({ sheets: { S: sheet } })).toEqual(['S!A1: Title', 'S!C9: far']);
  });

  it('a style is taken from the cell, or from its row when the cell has none', async () => {
    const rows = `${row('<c r="A1" s="1"><v>46085</v></c><c r="B1"><v>46085</v></c>')}<row r="2" s="1"><c r="A2"><v>46085</v></c><c r="B2" s="2"><v>46085</v></c></row>`;
    expect(await linesOf({ sheets: { S: rows }, formats: ['yyyy-mm-dd', '0.0'] })).toEqual(['S!A1: 2026-03-04', 'S!B1: 46085', 'S!A2: 2026-03-04', 'S!B2: 46085']);
  });

  it('text of more than one byte a letter is whole wherever it stands in a large part', async () => {
    const long = 'é漢😀'.repeat(30_000);
    const lines = await linesOf({ sheets: { S: `${row('<c r="A1" t="s"><v>1</v></c>')}` }, shared: `<si><t>${long}</t></si><si><t>${long}</t></si>` });
    expect(lines).toEqual([`S!A1: ${long.slice(0, 1000)}`]);
  });
});

describe('sheets', () => {
  const hidden = '<workbook xmlns:r="r"><sheets><sheet name="B &amp;amp; b" sheetId="1" r:id="rId2" state="hidden"/><sheet name="A" sheetId="2" r:id="rId1"/></sheets></workbook>';
  it('come in the order of their files, with their names, hidden ones too', async () => {
    expect(await linesOf({ sheets: { x: row(text('A1', 'one')), y: row(text('A1', 'two')) }, parts: { 'xl/workbook.xml': hidden } })).toEqual(['A!A1: one', 'B & b!A1: two']);
  });
  it('a sheet the workbook does not list gets the name of its file', async () => {
    expect(await linesOf({ sheets: { x: row(text('A1', 'one')) }, parts: { 'xl/_rels/workbook.xml.rels': '<Relationships/>' } })).toEqual(['Sheet1!A1: one']);
  });
  it('the eleventh sheet and the thirty-first column are not read', async () => {
    const r = await read({ sheets: Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`N${i + 1}`, row(text('AD1', 'in') + text('AE1', 'out'))])) });
    expect(r).toMatchObject({ ok: true, truncated: true, truncationLocator: 'read the first 10 sheets' });
    expect(r.ok && r.text.split('\n')).toEqual(Array.from({ length: 10 }, (_, i) => `N${i + 1}!AD1: in`));
  });
  it('a row without a number is the row after the last one', async () => {
    expect(await linesOf({ sheets: { S: `${row(text('A4', 'four'), 4)}<row>${text('A5', 'five')}</row>` } })).toEqual(['S!A4: four', 'S!A5: five']);
  });
});

describe('what is no spreadsheet', () => {
  const sheet = (xml: string): RawWorkbook => ({ sheets: { S: xml } });
  const ok = row(text('A1', 'text'));
  it.each([
    ['a tag closed by another', `<worksheet><sheetData>${ok}</row></sheetData></worksheet>`],
    ['an unknown entity', row(text('A1', '&nope;'))],
    ['a bare ampersand', row(text('A1', 'a & b'))],
    ['a character that XML does not allow', row(text('A1', 'a\u0001'))],
    ['a reference to such a character', row(text('A1', '&#0;'))],
    ['an attribute without quotes', '<row r=1/>'],
    ['the same attribute twice', '<row r="1" r="2"/>'],
    ['a cell that has no place', '<row r="1"><c><v>1</v></c></row>'],
    ['a column that no spreadsheet has', row('<c r="XFE1"><v>1</v></c>')],
    ['two roots', `<worksheet><sheetData>${ok}</sheetData></worksheet><worksheet/>`],
    ['words outside the root', `<worksheet><sheetData>${ok}</sheetData></worksheet> and more`],
  ])('%s gives corrupt', async (_, xml) => {
    await expect(read(sheet(xml))).rejects.toMatchObject({ outcome: 'corrupt' });
  });
  it('a sheet that stops in the middle is read up to there', async () => {
    expect(await linesOf(sheet(`<worksheet><sheetData>${ok}<row r="2`))).toEqual(['S!A1: text']);
  });
  it('no text gives noText, no workbook gives corrupt', async () => {
    await expect(read(sheet(row('<c r="A1"/>')))).rejects.toMatchObject({ outcome: 'noText' });
    await expect(read({ sheets: {} })).rejects.toMatchObject({ outcome: 'corrupt' });
  });
});
