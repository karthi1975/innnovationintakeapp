export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// The sample HECVAT (ARCH-local-mock 2.4): a small workbook in the HECVAT 4.x shape (a "START HERE" sheet that names the
// version, then rows with an id, a question and an answer), generated here at seed time. Every answer is made up and the
// "vendor" is invented. No file is committed.
import { rebuildZip } from '../../../adapters/documents/zipGuard.ts';

const ROWS: Record<string, [string, string, string, string][]> = {
  Organization: [
    ['DOCU-01', 'Does your organization have a documented information security policy?', 'Yes', 'Reviewed every year (made-up answer).'],
    ['DOCU-02', 'Is a person named as responsible for information security?', 'Yes', 'A made-up security lead.'],
  ],
  Product: [
    ['APPL-01', 'Is the product tested for common security flaws before each release?', 'Yes', 'Made-up answer.'],
    ['APPL-02', 'Can customers export their own data?', 'No', 'Made-up answer.'],
  ],
  Infrastructure: [['DATA-01', 'Is customer data encrypted when stored?', 'Yes', 'Made-up answer.']],
  Privacy: [['PRIV-01', 'Does the vendor publish how it handles personal information?', 'Yes', 'Made-up answer.']],
};

const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const OFFICE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006';
const TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

const escaped = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function sheetXml(rows: readonly (readonly (string | null)[])[]): string {
  const cell = (text: string | null, ref: string): string => (text === null ? '' : `<c r="${ref}" t="inlineStr"><is><t>${escaped(text)}</t></is></c>`);
  const xml = rows.map((cells, r) => `<row r="${r + 1}">${cells.map((text, c) => cell(text, `${'ABCDEF'[c]}${r + 1}`)).join('')}</row>`);
  return `${XML}<worksheet xmlns="${MAIN}"><sheetData>${xml.join('')}</sheetData></worksheet>`;
}

/** A made-up HECVAT-shaped workbook for the invented vendor "Example Vendor Inc.": the least a spreadsheet program needs to open it. */
export async function buildSampleHecvat(): Promise<Uint8Array> {
  const start = [
    [null, null, null, null, null, 'Version 4.1.6'],
    ['Sample file for the local test data. Example Vendor Inc. is an invented company.'],
    ['GNRL-01', 'Vendor name', 'Example Vendor Inc.'],
  ];
  const sheets = Object.entries({ 'START HERE': start, ...ROWS });
  const each = (write: (n: number, name: string) => string): string => sheets.map(([name], i) => write(i + 1, name)).join('');
  const parts: Record<string, string> = {
    '[Content_Types].xml': `${XML}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${TYPE}.sheet.main+xml"/>${each((n) => `<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="${TYPE}.worksheet+xml"/>`)}</Types>`,
    '_rels/.rels': `${XML}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${OFFICE}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${XML}<workbook xmlns="${MAIN}" xmlns:r="${OFFICE}"><sheets>${each((n, name) => `<sheet name="${escaped(name)}" sheetId="${n}" r:id="rId${n}"/>`)}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${XML}<Relationships xmlns="${PACKAGE}/relationships">${each((n) => `<Relationship Id="rId${n}" Type="${OFFICE}/worksheet" Target="worksheets/sheet${n}.xml"/>`)}</Relationships>`,
    ...Object.fromEntries(sheets.map(([, rows], i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(rows)])),
  };
  return new Uint8Array(rebuildZip(Object.entries(parts).map(([name, xml]) => ({ name, data: Buffer.from(xml) }))));
}
