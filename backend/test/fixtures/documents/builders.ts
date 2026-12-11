// Synthetic document fixtures, built in code. Nothing here is copied from a real file or a real person.
import { crc32, deflateRawSync } from 'node:zlib';

export interface ZipEntry {
  readonly name: string;
  readonly data: Uint8Array | string;
  /** Lie in the central directory about the uncompressed size (for container-guard tests). */
  readonly declaredUncompressed?: number;
}

function u16(n: number): Buffer {
  const b = Buffer.alloc(2);
  b.writeUInt16LE(n);
  return b;
}
function u32(n: number): Buffer {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n >>> 0);
  return b;
}

/** A small valid zip writer (deflate). */
export function buildZip(entries: readonly ZipEntry[]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const e of entries) {
    const raw = typeof e.data === 'string' ? Buffer.from(e.data, 'utf8') : Buffer.from(e.data);
    const comp = deflateRawSync(raw);
    const name = Buffer.from(e.name, 'utf8');
    const crc = crc32(raw);
    const local = Buffer.concat([
      u32(0x04034b50), u16(20), u16(0), u16(8), u16(0), u16(0x21), u32(crc), u32(comp.length), u32(raw.length),
      u16(name.length), u16(0), name, comp,
    ]);
    centrals.push(
      Buffer.concat([
        u32(0x02014b50), u16(20), u16(20), u16(0), u16(8), u16(0), u16(0x21), u32(crc), u32(comp.length),
        u32(e.declaredUncompressed ?? raw.length), u16(name.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset), name,
      ]),
    );
    locals.push(local);
    offset += local.length;
  }
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.concat([u32(0x06054b50), u16(0), u16(0), u16(entries.length), u16(entries.length), u32(cd.length), u32(offset), u16(0)]);
  return Buffer.concat([...locals, cd, eocd]);
}

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export type SheetCell = string | number | { formula: string; cached: string | number };
export interface SheetSpec {
  readonly name: string;
  /** Rows as column-A-first arrays; a null leaves the cell empty. */
  readonly rows: readonly (readonly (SheetCell | null)[])[];
  /** Row number of the first row (default 1). */
  readonly startRow?: number;
  /** Written into `<dimension>`, to imitate a sheet that reports a huge range. */
  readonly reportedRange?: string;
  /** A data validation over a huge range, as the real HECVAT has. */
  readonly hugeValidation?: boolean;
}

const COLS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

function sheetXml(s: SheetSpec): string {
  const start = s.startRow ?? 1;
  const rows = s.rows
    .map((cells, i) => {
      const r = start + i;
      const cs = cells
        .map((c, j) => {
          if (c === null) return '';
          const ref = `${COLS[j]}${r}`;
          if (typeof c === 'number') return `<c r="${ref}"><v>${c}</v></c>`;
          if (typeof c === 'string') return `<c r="${ref}" t="inlineStr"><is><t>${esc(c)}</t></is></c>`;
          const v = typeof c.cached === 'number' ? `<v>${c.cached}</v>` : `<v>${esc(c.cached)}</v>`;
          return `<c r="${ref}"${typeof c.cached === 'string' ? ' t="str"' : ''}><f>${esc(c.formula)}</f>${v}</c>`;
        })
        .join('');
      return `<row r="${r}">${cs}</row>`;
    })
    .join('');
  const dv = s.hugeValidation
    ? '<dataValidations count="1"><dataValidation type="list" sqref="C1:C1048576"><formula1>"Yes,No"</formula1></dataValidation></dataValidations>'
    : '';
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    (s.reportedRange ? `<dimension ref="${s.reportedRange}"/>` : '') +
    `<sheetData>${rows}</sheetData>${dv}</worksheet>`
  );
}

const EMPTY_SST = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="0" uniqueCount="0"/>';

/** `sharedStringsLast` imitates Excel's own part order (sheets before the shared strings), which makes exceljs spool sheets to temp files. */
export function buildXlsx(sheets: readonly SheetSpec[], extraEntries: readonly ZipEntry[] = [], sharedStringsLast = false): Buffer {
  const ct =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    sheets
      .map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
      .join('') +
    '</Types>';
  const rels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
  const wb =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
    sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') +
    '</sheets></workbook>';
  const wbRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    sheets
      .map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
      .join('') +
    '</Relationships>';
  return buildZip([
    { name: '[Content_Types].xml', data: ct },
    { name: '_rels/.rels', data: rels },
    { name: 'xl/workbook.xml', data: wb },
    { name: 'xl/_rels/workbook.xml.rels', data: wbRels },
    ...(sharedStringsLast ? [] : [{ name: 'xl/sharedStrings.xml', data: EMPTY_SST }]),
    ...sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheetXml(s) })),
    ...(sharedStringsLast ? [{ name: 'xl/sharedStrings.xml', data: EMPTY_SST }] : []),
    ...extraEntries,
  ]);
}

/** A HECVAT-shaped workbook: id in column A, question in B, answer in C, additional information in D. */
export function buildHecvatLikeXlsx(opts: { version?: string; huge?: boolean } = {}): Buffer {
  const version = opts.version ?? 'Version 4.1.6';
  const vendor = (name: string, id: string, startRow: number): SheetSpec => ({
    name,
    startRow,
    rows: [
      [id, { formula: `VLOOKUP($A${startRow},Questions!$A$2:$X$333,2,0)&""`, cached: `Question text for ${id}` }, 'Yes', `Extra note for ${id}`],
    ],
  });
  return buildXlsx([
    {
      name: 'START HERE',
      rows: [
        [null, null, null, null, null, { formula: "'Auto Responses'!$A$36", cached: version }],
        ['Instructions for Solution Providers'],
        ['GNRL-01', { formula: 'A1', cached: 'Provider' }, 'Example Vendor Inc.'],
      ],
    },
    {
      name: 'Organization',
      rows: [
        ['Cells contained in this worksheet may contain dropdowns'],
        ['DOCU-01', { formula: '1+1', cached: 'Does a policy exist?' }, 'Yes', 'Reviewed yearly'],
        ['not an id', 'x', 'y'],
        ['COMP-100', 'Three digit id', 'No', null],
      ],
    },
    vendor('Product', 'APPL-01', 5),
    {
      name: 'AI',
      rows: [['AIGN-01', 'Do you use AI?', 'No', null]],
      ...(opts.huge ? { reportedRange: 'A1:XFD1048576', hugeValidation: true } : {}),
    },
    { name: 'Institution Evaluation', rows: [['EVAL-01', 'Should be skipped', 'Skipped answer', null]] },
    { name: 'Analyst Reference', rows: [['ANAL-01', 'Also skipped', 'x', null]] },
  ]);
}

// --- PDF ---------------------------------------------------------------------------------------------------------

export interface PdfOptions {
  /** One entry per page; an empty string makes an image-only (no text) page. */
  readonly pages: readonly string[];
  /** Add an /Encrypt dictionary (a standard handler needing a password). */
  readonly encrypted?: boolean;
}

export function buildPdf(opts: PdfOptions): Buffer {
  const objs: string[] = [];
  const n = opts.pages.length;
  objs.push('<< /Type /Catalog /Pages 2 0 R >>');
  objs.push(`<< /Type /Pages /Kids [${opts.pages.map((_, i) => `${3 + i * 2} 0 R`).join(' ')}] /Count ${n} >>`);
  opts.pages.forEach((text, i) => {
    const content = 4 + i * 2;
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${content} 0 R /Resources << /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >> >> >>`);
    const stream =
      text === ''
        ? '0.5 g 50 50 400 400 re f'
        : text
            .split('\n')
            .map((l, k) => `BT /F1 12 Tf 50 ${740 - k * 16} Td (${l.replace(/[\\()]/g, '\\$&')}) Tj ET`)
            .join('\n');
    objs.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  });
  const encryptNo = objs.length + 1;
  if (opts.encrypted) {
    const hex = '00'.repeat(32);
    objs.push(`<< /Filter /Standard /V 1 /R 2 /P -4 /O <${hex}> /U <${hex}> >>`);
  }
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) out += `${String(off).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R${opts.encrypted ? ` /Encrypt ${encryptNo} 0 R /ID [<${'11'.repeat(16)}> <${'11'.repeat(16)}>]` : ''} >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

// --- DOCX --------------------------------------------------------------------------------------------------------

export function buildDocx(paragraphs: readonly string[]): Buffer {
  const body = paragraphs.map((p) => `<w:p><w:r><w:t>${esc(p)}</w:t></w:r></w:p>`).join('');
  return buildZip([
    {
      name: '[Content_Types].xml',
      data:
        '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    },
    {
      name: '_rels/.rels',
      data:
        '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    },
    {
      name: 'word/document.xml',
      data: `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`,
    },
  ]);
}

/** The 8-byte PNG signature plus filler: enough to be recognisably not a document. */
export const PNG_BYTES = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);
