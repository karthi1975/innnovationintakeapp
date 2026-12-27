// Spreadsheets made to exhaust the reader. Each goes through the child process, as an uploaded file does, and must end well inside the
// 15 seconds and the memory a reader may have. Random bytes in a comment keep each part under the compression limit of the zip guard.
import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { rawParts } from '../../../test/fixtures/documents/rawXlsx.ts';
import { createDocumentTextExtractor } from './createDocumentTextExtractor.ts';
import { zipDeflated } from './testZips.ts';
import { XML_LIMITS } from './xmlScanner.ts';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const noise = `<!--${randomBytes(500_000).toString('hex')}-->`;
const fill = (piece: string, megabytes = 40): string => piece.repeat(Math.floor((megabytes * 1024 * 1024) / Buffer.byteLength(piece)));
const sheet = (rows: string): string => `<worksheet>${noise}<sheetData>${rows}</sheetData></worksheet>`;
const cell = (text: string): string => `<row r="1"><c r="A1" t="str"><v>${text}</v></c></row>`;

async function outcomeOf(part: string, xml: string): Promise<{ outcome: string; ms: number }> {
  const parts = { ...rawParts({ sheets: { S: cell('hi') } }), [part]: xml };
  const bytes = new Uint8Array(zipDeflated(Object.entries(parts).map(([name, data]) => ({ name, data: Buffer.from(data as string) }))));
  const started = performance.now();
  const r = await createDocumentTextExtractor().extract({ bytes, contentType: XLSX, profile: 'generic' });
  return { outcome: r.ok ? `ok ${r.text}` : r.outcome, ms: performance.now() - started };
}

describe('a spreadsheet of 40 MB made to waste time or memory', () => {
  const SHEET = 'xl/worksheets/sheet1.xml';
  it.each([
    ['the same cell again and again', SHEET, () => sheet(`<row r="1">${fill('<c r="A1"><v>1</v></c>')}</row>`), /^ok S!A1: 1$/],
    ['empty rows', SHEET, () => sheet(fill('<row r="1"/>')), /^noText$/],
    ['tags inside tags', SHEET, () => noise + fill('<a>'), /^corrupt$/],
    ['spaces in a tag', SHEET, () => `${noise}<a${fill(' ')}>`, /^noText$/],
    ['no-break spaces in a tag', SHEET, () => `${noise}<a ${fill('\u00a0')}>`, /^corrupt$/],
    ['no-break spaces in a closing tag', SHEET, () => `${noise}<a></a${fill('\u00a0')}!>`, /^corrupt$/],
    ['attributes', SHEET, () => `${noise}<a${fill(' b="c"')}>`, /^corrupt$/],
    ['quotes', SHEET, () => `${noise}<a ${fill('"')}`, /^noText$/],
    ['comments that never end', SHEET, () => noise + fill('<!-- '), /^corrupt$/],
    ['digits of one character number', SHEET, () => sheet(cell(`&#${fill('1')};`)), /^corrupt$/],
    ['spaces in one text', SHEET, () => sheet(cell(`a${fill(' ')}b`)), /^ok S!A1: a b$/],
    [
      'entities defined by entities',
      SHEET,
      () => `<!DOCTYPE w [<!ENTITY a "aaaa"><!ENTITY b "&a;&a;&a;">${fill('<!ENTITY c "&b;&b;">')}]>${sheet(cell('&c;'))}`,
      /^(corrupt|containerRefused)$/,
    ],
    ['formulas that give 0', SHEET, () => sheet(fill('<row r="1"><c r="A1"><f>X</f><v>0</v></c></row>')), /^ok S!A1: 0\n/],
    ['CDATA in pieces', SHEET, () => sheet(cell(fill('<![CDATA[a]]>'))), /^(ok S!A1: a{1000}|tooLarge)$/],
    ['one CDATA of entities', SHEET, () => sheet(cell(`<![CDATA[${fill('&lt;')}]]>`)), /^ok S!A1: (&lt;){250}$/],
    ['pieces of rich text in a cell', SHEET, () => sheet(`<row r="1"><c r="A1" t="inlineStr"><is>${fill('<r><t>a</t></r>')}</is></c></row>`), /^(ok S!A1: a{1000}|tooLarge)$/],
    ['shared texts', 'xl/sharedStrings.xml', () => `<sst>${noise}${fill('<si><t>abc</t></si>')}</sst>`, /^(ok S!A1: hi|tooLarge)$/],
    ['sheets in the workbook', 'xl/workbook.xml', () => `<workbook>${noise}<sheets>${fill('<sheet name="S" r:id="rId1"/>')}</sheets></workbook>`, /^(ok S!A1: hi|tooLarge)$/],
  ])('%s', async (_, part, xml, expected) => {
    const { outcome, ms } = await outcomeOf(part, xml());
    expect(outcome).toMatch(expected);
    expect(ms).toBeLessThan(10_000);
  });
});

describe('entities and names from outside', () => {
  it('an entity that names a file or an address is never fetched', async () => {
    const doctype = '<!DOCTYPE w [<!ENTITY f SYSTEM "file:///etc/hosts"><!ENTITY % p SYSTEM "http://127.0.0.1:1/x">]>';
    expect((await outcomeOf('xl/worksheets/sheet1.xml', doctype + sheet(cell('&f;')))).outcome).toBe('corrupt');
    expect((await outcomeOf('xl/worksheets/sheet1.xml', doctype + sheet(cell('plain')))).outcome).toBe('ok S!A1: plain');
  });

  it('a part whose name points out of the file is not a sheet', async () => {
    const parts = { ...rawParts({ sheets: { S: cell('hi') } }), '../xl/worksheets/sheet2.xml': 'x', 'xl/worksheets/../sheet3.xml': 'x', '/xl/worksheets/sheet4.xml': 'x' };
    const bytes = new Uint8Array(zipDeflated(Object.entries(parts).map(([name, data]) => ({ name, data: Buffer.from(data as string) }))));
    expect(await createDocumentTextExtractor().extract({ bytes, contentType: XLSX, profile: 'generic' })).toMatchObject({ ok: true, text: 'S!A1: hi' });
  });

  it('tags may stand in each other as deep as any spreadsheet needs, and no deeper', async () => {
    const deep = (n: number): string => `${'<a>'.repeat(n)}${'</a>'.repeat(n)}`;
    expect((await outcomeOf('xl/worksheets/sheet1.xml', deep(XML_LIMITS.depth))).outcome).toBe('noText');
    expect((await outcomeOf('xl/worksheets/sheet1.xml', deep(XML_LIMITS.depth + 1))).outcome).toBe('corrupt');
  });
});
