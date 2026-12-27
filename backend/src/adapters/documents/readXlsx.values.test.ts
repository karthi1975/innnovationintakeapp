// Values that were once lost on the way: a formula that gives 0, TRUE or FALSE, text in pieces inside a cell, and CDATA.
import { describe, expect, it } from 'vitest';
import type { ExtractedDocumentText } from '@intake/shared/ports/documents';
import { rawXlsx, type RawWorkbook } from '../../../test/fixtures/documents/rawXlsx.ts';
import { readXlsx } from './readXlsx.ts';

const read = async (book: RawWorkbook, profile: 'generic' | 'hecvat4' = 'generic', limitChars = 40_000): Promise<ExtractedDocumentText> => {
  const r = await readXlsx(rawXlsx(book), { profile, limitChars });
  if (!r.ok) throw new Error('not read');
  return r;
};
const linesOf = async (cells: string, book: Partial<RawWorkbook> = {}): Promise<string[]> => (await read({ sheets: { S: `<row r="1">${cells}</row>` }, ...book })).text.split('\n');
const inline = (ref: string, is: string): string => `<c r="${ref}" t="inlineStr"><is>${is}</is></c>`;

describe('a formula with the stored result', () => {
  it('0 gives 0, with a number format too; no result, an empty text and an error give nothing', async () => {
    const cells =
      '<c r="A1"><f>B1-B1</f><v>0</v></c><c r="B1" s="1"><f>X</f><v>0</v></c><c r="C1"><f>X</f></c><c r="D1" t="str"><f>X</f><v></v></c><c r="E1"><f>X</f><v/></c>' +
      '<c r="F1" t="e"><f>1/0</f><v>#DIV/0!</v></c><c r="G1"><f>X</f><v>0.0</v></c><c r="H1"><f>X</f><v>-0</v></c>';
    expect(await linesOf(cells, { formats: ['#,##0.00'] })).toEqual(['S!A1: 0', 'S!B1: 0', 'S!G1: 0', 'S!H1: 0']);
  });

  it.each([
    [false, ['S!A1: 0', 'S!B1: 0', 'S!C1: 00:00', 'S!D1: 0:00', 'S!E1: 0', 'S!F1: 0', 'S!G1: 00:00', 'S!H1: 0:00']],
    [true, ['S!A1: 1904-01-01', 'S!B1: 1904-01-01 00:00', 'S!C1: 00:00', 'S!D1: 0:00', 'S!E1: 1904-01-01', 'S!F1: 1904-01-01 00:00', 'S!G1: 00:00', 'S!H1: 0:00']],
  ])('0 in a date or time format is what a typed 0 is (from 1904: %s)', async (date1904, expected) => {
    const cells = ['<v>0</v>', '<f>X</f><v>0</v>'].flatMap((v, i) => [1, 2, 3, 4].map((s) => `<c r="${'ABCDEFGH'[i * 4 + s - 1]}1" s="${s}">${v}</c>`)).join('');
    expect(await linesOf(cells, { formats: ['yyyy-mm-dd', 'yyyy-mm-dd h:mm', 'h:mm', '[h]:mm'], date1904 })).toEqual(expected);
  });

  it('TRUE or FALSE is as a typed one, also for a shared formula and in a date format', async () => {
    const cell = (ref: string, f: string, v: string): string => `<c r="${ref}1" s="1" t="b">${f}<v>${v}</v></c>`;
    const shared = '<f t="shared" si="0"/>';
    const cells = [
      cell('A', '', '1'),
      cell('B', '', '0'),
      cell('C', '<f>X</f>', '1'),
      cell('D', '<f>X</f>', '0'),
      cell('E', shared, '1'),
      cell('F', shared, '0'),
      cell('G', '<f>X</f>', ''),
    ].join('');
    expect(await linesOf(cells, { formats: ['yyyy-mm-dd'] })).toEqual(['S!A1: true', 'S!B1: false', 'S!C1: true', 'S!D1: false', 'S!E1: true', 'S!F1: false']);
  });

  it.each([
    ['', 'typed'],
    ['<f>X</f>', 'a formula'],
    ['<f t="shared" si="0"/>', 'a shared formula'],
  ])('a yes or no cell reads its words in any letter case, and other words as they stand (%s %s)', async (f) => {
    const stored = ['1', '0', 'true', 'false', 'TRUE', 'FALSE', 'True', 'False', ' false ', 'nope', '#N/A', '2', ''];
    const cells = stored.map((v, i) => `<c r="${'ABCDEFGHIJKLM'[i]}1" t="b">${f}<v>${v}</v></c>`).join('');
    const read = ['true', 'false', 'true', 'false', 'true', 'false', 'true', 'false', 'false', 'nope', '#N/A', '2'];
    expect(await linesOf(cells)).toEqual(read.map((t, i) => `S!${'ABCDEFGHIJKLM'[i]}1: ${t}`));
  });

  it('0 and FALSE are in a HECVAT answer', async () => {
    const start = '<row r="1"><c r="A1" t="str"><v>Version 4.1</v></c></row>';
    const row = `<row r="2">${inline('A2', '<t>DOCU-01</t>')}${inline('B2', '<t>How many?</t>')}<c r="C2"><f>X</f><v>0</v></c><c r="D2" t="b"><f>X</f><v>0</v></c></row>`;
    expect((await read({ sheets: { 'START HERE': start, Organization: row } }, 'hecvat4')).text).toBe('DOCU-01 | How many? | 0 | false');
  });
});

describe('a sheet full of formulas that give 0', () => {
  const zeros = (rows: number): string =>
    Array.from({ length: rows }, (_, r) => `<row r="${r + 1}">${[...'ABCDEFGHIJ'].map((c) => `<c r="${c}${r + 1}"><f>X</f><v>0</v></c>`).join('')}</row>`).join('');
  const last = `<row r="1">${inline('A1', '<t>The last words</t>')}</row>`;

  it('is read when it fits', async () => {
    const r = await read({ sheets: { Z: zeros(2), Last: last } });
    expect(r).toMatchObject({ truncated: false, notes: [] });
    expect(r.text.split('\n')).toHaveLength(21);
  });

  it('does not take the place of the text after it: the zeros are left out, and a note says so', async () => {
    const r = await read({ sheets: { First: last, Z: zeros(1500), Last: last } });
    expect(r).toMatchObject({ text: 'First!A1: The last words\nLast!A1: The last words', truncated: false });
    expect(r.notes).toEqual(['Formulas that give 0 were left out, because the text did not fit with them.']);
  });

  it('is read as far as it goes when there is nothing else', async () => {
    const r = await read({ sheets: { Z: zeros(1500) } });
    expect(r).toMatchObject({ truncated: true, notes: [] });
    expect(r.text.length).toBeGreaterThan(39_990);
  });
});

describe('text in pieces inside the cell', () => {
  it('keeps every piece in order, without the reading aid, as the shared table does', async () => {
    const pieces = '<r><t>We are </t></r><r><rPr><b/></rPr><t>not</t></r><r><t xml:space="preserve"> certified</t></r>';
    const aid = '<r><t>漢</t></r><r><t>字</t></r><rPh sb="0" eb="1"><t>kana</t></rPh>';
    const cells = `${inline('A1', pieces)}${inline('B1', aid)}<c r="C1" t="s"><v>0</v></c><c r="D1" t="s"><v>1</v></c>`;
    expect(await linesOf(cells, { shared: `<si>${pieces}</si><si>${aid}</si>` })).toEqual(['S!A1: We are not certified', 'S!B1: 漢字', 'S!C1: We are not certified', 'S!D1: 漢字']);
  });

  it('entities are read in each piece, never across two', async () => {
    expect(await linesOf(inline('A1', '<r><t>a &amp;lt; b </t></r><r><t>&amp;</t></r><r><t>lt;</t></r>'))).toEqual(['S!A1: a < b &lt;']);
  });
});

describe('CDATA', () => {
  const SENTENCE = 'We are <![CDATA[NOT]]> certified';
  it('is text in the shared table, in the cell and in the stored result of a formula', async () => {
    const cells = `<c r="A1" t="s"><v>0</v></c>${inline('B1', `<t>${SENTENCE}</t>`)}<c r="C1" t="str"><f>X</f><v>${SENTENCE}</v></c>${inline('D1', `<r><t>${SENTENCE}</t></r><r><t><![CDATA[!]]></t></r>`)}<c r="E1"><v><![CDATA[5]]></v></c>`;
    const said = 'We are NOT certified';
    expect(await linesOf(cells, { shared: `<si><t>${SENTENCE}</t></si>` })).toEqual([`S!A1: ${said}`, `S!B1: ${said}`, `S!C1: ${said}`, `S!D1: ${said}!`, 'S!E1: 5']);
  });

  it('has no entities, and may hold tags and brackets', async () => {
    const odd = '<![CDATA[&lt;b> &amp; </t> &x; ]] > &#65;]]>';
    const cells = `<c r="A1" t="s"><v>0</v></c>${inline('B1', `<t>${odd}</t>`)}${inline('C1', '<t>&amp;<![CDATA[lt;]]></t>')}`;
    const said = '&lt;b> &amp; </t> &x; ]] > &#65;';
    expect(await linesOf(cells, { shared: `<si><t>${odd}</t></si>` })).toEqual([`S!A1: ${said}`, `S!B1: ${said}`, 'S!C1: &lt;']);
  });

  it('counts for the size limits and may not hold a character XML does not allow', async () => {
    const r = await read({ sheets: { S: `<row r="1">${inline('A1', `<t><![CDATA[${'x'.repeat(5000)}]]></t>`)}${inline('B1', '<t>after</t>')}</row>` } }, 'generic', 500);
    expect(r).toMatchObject({ truncated: true, chars: 500 });
    await expect(read({ sheets: { S: `<row r="1">${inline('A1', '<t><![CDATA[\u0001]]></t>')}</row>` } })).rejects.toMatchObject({ outcome: 'corrupt' });
  });
});
