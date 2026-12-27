// A workbook written part by part, so that a test decides the exact XML. Parts are stored, not compressed, so a very repetitive part is
// not refused for its compression before the reader sees it. The files are complete workbooks: a spreadsheet program can open them.
import { rebuildZip } from '../../../src/adapters/documents/zipGuard.ts';

const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const OFFICE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006';
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

export const escapeXml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export interface RawWorkbook {
  /** Sheet name to the content of its `<sheetData>`, or a whole sheet part when it starts with `<?xml` or `<worksheet`. */
  readonly sheets: Readonly<Record<string, string>>;
  /** The content of `<sst>`. */
  readonly shared?: string;
  /** The content of `<styleSheet>`, or `formats`: one style for each number format, from style 1 on. */
  readonly styles?: string;
  readonly formats?: readonly string[];
  readonly date1904?: boolean;
  /** Replace whole parts, or add some. */
  readonly parts?: Readonly<Record<string, string | Buffer>>;
}

const formatStyles = (formats: readonly string[]): string =>
  `<numFmts count="${formats.length}">${formats.map((f, i) => `<numFmt numFmtId="${200 + i}" formatCode="${escapeXml(f)}"/>`).join('')}</numFmts>` +
  `<cellXfs count="${formats.length + 1}"><xf numFmtId="0"/>${formats.map((_, i) => `<xf numFmtId="${200 + i}" applyNumberFormat="1"/>`).join('')}</cellXfs>`;

export function rawParts(book: RawWorkbook): Record<string, string | Buffer> {
  const names = Object.keys(book.sheets);
  const styles = book.styles ?? (book.formats === undefined ? undefined : formatStyles(book.formats));
  return {
    '[Content_Types].xml': `${XML}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/></Types>`,
    'xl/workbook.xml': `${XML}<workbook xmlns="${MAIN}" xmlns:r="${OFFICE}"><workbookPr${book.date1904 === true ? ' date1904="1"' : ''}/><sheets>${names
      .map((n, i) => `<sheet name="${escapeXml(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
      .join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${XML}<Relationships xmlns="${PACKAGE}/relationships">${names
      .map((_, i) => `<Relationship Id="rId${i + 1}" Type="${OFFICE}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
      .join('')}</Relationships>`,
    ...(book.shared === undefined ? {} : { 'xl/sharedStrings.xml': `${XML}<sst xmlns="${MAIN}">${book.shared}</sst>` }),
    ...(styles === undefined ? {} : { 'xl/styles.xml': `${XML}<styleSheet xmlns="${MAIN}">${styles}</styleSheet>` }),
    ...Object.fromEntries(
      Object.values(book.sheets).map((xml, i) => [
        `xl/worksheets/sheet${i + 1}.xml`,
        /^<(\?xml|worksheet)/.test(xml) ? xml : `${XML}<worksheet xmlns="${MAIN}"><sheetData>${xml}</sheetData></worksheet>`,
      ]),
    ),
    ...book.parts,
  };
}

export const rawXlsx = (book: RawWorkbook): Uint8Array => rebuildZip(Object.entries(rawParts(book)).map(([name, data]) => ({ name, data: Buffer.from(data as string) })));
