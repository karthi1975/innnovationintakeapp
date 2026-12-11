import { afterEach, describe, expect, it, vi } from 'vitest';
import { safeId } from '@intake/shared/ports/logger';
import type { DocExtractEvent, DocumentTextResult } from '@intake/shared/ports/documents';
import {
  buildDocx, buildHecvatLikeXlsx, buildPdf, buildXlsx, buildZip, PNG_BYTES,
} from '../../../test/fixtures/documents/builders.ts';
import { createDocumentTextExtractor } from './createDocumentTextExtractor.ts';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

function setup(opts: Parameters<typeof createDocumentTextExtractor>[0] = {}) {
  const events: DocExtractEvent[] = [];
  const extractor = createDocumentTextExtractor({ log: { record: (e) => events.push(e) }, ...opts });
  return { extractor, events };
}

function ok(r: DocumentTextResult) {
  if (!r.ok) throw new Error(`expected text, got ${r.outcome}`);
  return r;
}

afterEach(() => vi.useRealTimers());

describe('xlsx, profile hecvat4', () => {
  it('yields only id-pattern rows from vendor sheets, with cached formula values', async () => {
    const { extractor } = setup();
    const r = ok(await extractor.extract({ bytes: buildHecvatLikeXlsx(), contentType: XLSX, profile: 'hecvat4' }));
    const lines = r.text.split('\n');
    expect(lines).toEqual([
      'GNRL-01 | Provider | Example Vendor Inc.',
      'DOCU-01 | Does a policy exist? | Yes | Reviewed yearly',
      'COMP-100 | Three digit id | No',
      'APPL-01 | Question text for APPL-01 | Yes | Extra note for APPL-01',
      'AIGN-01 | Do you use AI? | No',
    ]);
    expect(r.text).not.toContain('Skipped');
    expect(r.text).not.toContain('not an id');
    expect(r.notes).toEqual([]);
    expect(r.truncated).toBe(false);
  });

  it('reads every sheet when the shared strings part comes after the sheets (the order Excel writes)', async () => {
    const bytes = buildXlsx(
      [
        { name: 'START HERE', rows: [['Version 4.16']] },
        { name: 'Organization', rows: [['DOCU-01', 'Q one', 'Yes', null]] },
        { name: 'Product', rows: [['APPL-01', 'Q two', 'No', null]] },
      ],
      [],
      true,
    );
    const { extractor } = setup();
    const r = ok(await extractor.extract({ bytes, contentType: XLSX, profile: 'hecvat4' }));
    expect(r.text.split('\n')).toEqual(['DOCU-01 | Q one | Yes', 'APPL-01 | Q two | No']);
  });

  it('falls back to the generic profile, with a note, when START HERE is not version 4', async () => {
    const { extractor } = setup();
    const r = ok(await extractor.extract({ bytes: buildHecvatLikeXlsx({ version: 'Version 3.06' }), contentType: XLSX, profile: 'hecvat4' }));
    expect(r.notes[0]).toMatch(/not a HECVAT 4/);
    expect(r.text).toContain('Organization!A2: DOCU-01');
  });

  it('finishes in under 2 s for sheets that report a huge range and a huge data validation', async () => {
    const { extractor } = setup();
    const bytes = buildHecvatLikeXlsx({ huge: true });
    const t = Date.now();
    const r = ok(await extractor.extract({ bytes, contentType: XLSX, profile: 'hecvat4' }));
    expect(Date.now() - t).toBeLessThan(2000);
    expect(r.text).toContain('AIGN-01 | Do you use AI? | No');
  });

  it('stops at 2000 rows per sheet and says so', async () => {
    const rows = Array.from({ length: 2500 }, (_, i) => [`ROWS-${String(i + 1).padStart(2, '0')}`.slice(0, 7), 'q', 'a', null] as const);
    // Valid ids need 2 or 3 digits; reuse a small id and rely on the row number for the cap.
    const many = rows.map(() => ['ROWS-01', 'q', 'a', null] as const);
    const bytes = buildXlsx([
      { name: 'START HERE', rows: [['Version 4.16']] },
      { name: 'Product', rows: many },
    ]);
    const { extractor } = setup();
    const r = ok(await extractor.extract({ bytes, contentType: XLSX, profile: 'hecvat4' }));
    expect(r.text.split('\n')).toHaveLength(2000);
    expect(r.truncated).toBe(true);
    expect(r.truncationLocator).toMatch(/2000 rows/);
  });
});

describe('xlsx, profile generic', () => {
  it('lists non-empty cells with sheet addresses and cached values', async () => {
    const bytes = buildXlsx([{ name: 'Costs', rows: [['Item', 'Price'], ['Pen', { formula: '1+1', cached: 2 }], [null, null, 'far']] }]);
    const { extractor } = setup();
    const r = ok(await extractor.extract({ bytes, contentType: XLSX, profile: 'generic' }));
    expect(r.text.split('\n')).toEqual(['Costs!A1: Item', 'Costs!B1: Price', 'Costs!A2: Pen', 'Costs!B2: 2', 'Costs!C3: far']);
  });

  it('reports truncation at 40000 characters with a locator', async () => {
    const long = 'x'.repeat(900);
    const bytes = buildXlsx([{ name: 'Big', rows: Array.from({ length: 100 }, () => [long]) }]);
    const { extractor, events } = setup();
    const r = ok(await extractor.extract({ bytes, contentType: XLSX, profile: 'generic' }));
    expect(r.chars).toBe(40_000);
    expect(r.text).toHaveLength(40_000);
    expect(r.truncated).toBe(true);
    expect(r.truncationLocator).toMatch(/^read the first 40000 characters \(rows up to Big!A\d+\)$/);
    expect(events[0]).toMatchObject({ truncated: true, chars: 40_000, outcome: 'ok' });
  });

  it('uses the smaller of 40000 and the remaining job budget', async () => {
    const bytes = buildXlsx([{ name: 'S', rows: Array.from({ length: 50 }, () => ['y'.repeat(100)]) }]);
    const { extractor } = setup();
    const r = ok(await extractor.extract({ bytes, contentType: XLSX, profile: 'generic', remainingBudgetChars: 500 }));
    expect(r.chars).toBe(500);
    expect(r.truncated).toBe(true);
  });
});

describe('outcomes', () => {
  it('too many zip entries gives containerRefused', async () => {
    const entries = Array.from({ length: 2001 }, (_, i) => ({ name: `e${i}.txt`, data: 'a' }));
    const { extractor } = setup();
    expect(await extractor.extract({ bytes: buildZip(entries), contentType: XLSX, profile: 'generic' })).toEqual({ ok: false, outcome: 'containerRefused' });
  });

  it('a zip bomb (more than 100 MB uncompressed) gives containerRefused', async () => {
    const bytes = buildZip([{ name: 'xl/worksheets/sheet1.xml', data: 'a', declaredUncompressed: 150 * 1024 * 1024 }]);
    const { extractor } = setup();
    expect(await extractor.extract({ bytes, contentType: DOCX, profile: 'generic' })).toEqual({ ok: false, outcome: 'containerRefused' });
  });

  it('an entry compressed more than 100:1 gives containerRefused', async () => {
    const bytes = buildZip([{ name: 'a.xml', data: '0'.repeat(200_000) }]); // deflates to about 200 bytes
    const { extractor } = setup();
    expect(await extractor.extract({ bytes, contentType: XLSX, profile: 'generic' })).toEqual({ ok: false, outcome: 'containerRefused' });
  });

  it('a zip whose central directory understates its sizes cannot expand past the declared size (containerRefused)', async () => {
    const bytes = buildZip([{ name: 'word/document.xml', data: 'a'.repeat(3000), declaredUncompressed: 100 }]);
    const { extractor } = setup();
    expect(await extractor.extract({ bytes, contentType: DOCX, profile: 'generic' })).toEqual({ ok: false, outcome: 'containerRefused' });
  });

  it('an encrypted PDF gives encrypted', async () => {
    const { extractor } = setup();
    const r = await extractor.extract({ bytes: buildPdf({ pages: ['secret'], encrypted: true }), contentType: 'application/pdf', profile: 'generic' });
    expect(r).toEqual({ ok: false, outcome: 'encrypted' });
  });

  it('an Office password file (OLE container) gives encrypted', async () => {
    const bytes = Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.alloc(600)]);
    const { extractor } = setup();
    expect(await extractor.extract({ bytes, contentType: DOCX, profile: 'generic' })).toEqual({ ok: false, outcome: 'encrypted' });
  });

  it('an image-only PDF gives noText', async () => {
    const { extractor } = setup();
    const r = await extractor.extract({ bytes: buildPdf({ pages: ['', '', ''] }), contentType: 'application/pdf', profile: 'generic' });
    expect(r).toEqual({ ok: false, outcome: 'noText' });
  });

  it('a PNG gives unsupportedType', async () => {
    const { extractor } = setup();
    expect(await extractor.extract({ bytes: PNG_BYTES, contentType: 'image/png', profile: 'generic' })).toEqual({ ok: false, outcome: 'unsupportedType' });
  });

  it('bytes that are not the declared type give corrupt', async () => {
    const { extractor } = setup();
    expect(await extractor.extract({ bytes: PNG_BYTES, contentType: 'application/pdf', profile: 'generic' })).toEqual({ ok: false, outcome: 'corrupt' });
    expect(await extractor.extract({ bytes: PNG_BYTES, contentType: XLSX, profile: 'generic' })).toEqual({ ok: false, outcome: 'corrupt' });
  });

  it('too large input gives tooLarge and an exhausted budget gives overBudget', async () => {
    const { extractor } = setup({ maxInputBytes: 10 });
    expect(await extractor.extract({ bytes: Buffer.alloc(11), contentType: 'text/plain', profile: 'generic' })).toEqual({ ok: false, outcome: 'tooLarge' });
    const other = setup().extractor;
    expect(await other.extract({ bytes: Buffer.from('hi'), contentType: 'text/plain', profile: 'generic', remainingBudgetChars: 0 })).toEqual({ ok: false, outcome: 'overBudget' });
  });

  it('a reader that never finishes gives timeout after 15 s (fake timers)', async () => {
    vi.useFakeTimers();
    const { extractor, events } = setup({ readers: { plain: () => new Promise(() => undefined) } });
    const pending = extractor.extract({ bytes: Buffer.from('hi'), contentType: 'text/plain', profile: 'generic' });
    await vi.advanceTimersByTimeAsync(14_999);
    let settled = false;
    void pending.then(() => (settled = true));
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await pending).toEqual({ ok: false, outcome: 'timeout' });
    expect(events[0]?.outcome).toBe('timeout');
  });

  it('a reader that throws something unexpected gives corrupt, never a throw', async () => {
    const { extractor } = setup({ readers: { plain: () => Promise.reject(new Error('boom')) } });
    expect(await extractor.extract({ bytes: Buffer.from('hi'), contentType: 'text/plain', profile: 'generic' })).toEqual({ ok: false, outcome: 'corrupt' });
  });
});

describe('pdf, docx, text', () => {
  it('reads the text layer of a PDF, page by page', async () => {
    const { extractor } = setup();
    const r = ok(await extractor.extract({ bytes: buildPdf({ pages: ['Hello page one', 'Second page text'] }), contentType: 'application/pdf', profile: 'generic' }));
    expect(r.text).toContain('Hello page one');
    expect(r.text).toContain('Second page text');
  });

  it('gives noText for a PDF with more than 2 pages and under 200 characters', async () => {
    const { extractor } = setup();
    const r = await extractor.extract({ bytes: buildPdf({ pages: ['a', 'b', 'c'] }), contentType: 'application/pdf', profile: 'generic' });
    expect(r).toEqual({ ok: false, outcome: 'noText' });
  });

  it('reads DOCX body text', async () => {
    const { extractor } = setup();
    const r = ok(await extractor.extract({ bytes: buildDocx(['First paragraph', 'Second paragraph']), contentType: DOCX, profile: 'generic' }));
    expect(r.text).toContain('First paragraph');
    expect(r.text).toContain('Second paragraph');
  });

  it('reads UTF-8 text and CSV, tolerating a byte order mark and a content-type parameter', async () => {
    const { extractor } = setup();
    const bom = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('a,b\n1,2\n', 'utf8')]);
    const r = ok(await extractor.extract({ bytes: bom, contentType: 'text/csv; charset=utf-8', profile: 'generic' }));
    expect(r.text.startsWith('a,b')).toBe(true);
    expect(await extractor.extract({ bytes: Buffer.from('   \n'), contentType: 'text/plain', profile: 'generic' })).toEqual({ ok: false, outcome: 'noText' });
  });
});

describe('logging and network', () => {
  it('logs exactly one metadata-only event that contains no text and no filename', async () => {
    const { extractor, events } = setup();
    const secret = 'ULTRA-SECRET-CONTENT';
    await extractor.extract({
      bytes: Buffer.from(secret), contentType: 'text/plain', profile: 'generic',
      attachmentId: safeId('att-1'), documentKindId: safeId('hecvat'),
    });
    expect(events).toHaveLength(1);
    const event = events[0]!;
    expect(Object.keys(event).sort()).toEqual(['attachmentId', 'bytes', 'chars', 'contentType', 'documentKindId', 'kind', 'ms', 'outcome', 'truncated']);
    expect(JSON.stringify(event)).not.toContain(secret);
    expect(event).toMatchObject({ kind: 'docExtract', outcome: 'ok', bytes: secret.length, chars: secret.length });
  });

  it('uses no network (the suite-wide guard fails any outside connection, and a local one is not opened either)', async () => {
    const net = await import('node:net');
    const spy = vi.spyOn(net.Socket.prototype, 'connect');
    const { extractor } = setup();
    await extractor.extract({ bytes: buildHecvatLikeXlsx(), contentType: XLSX, profile: 'hecvat4' });
    await extractor.extract({ bytes: buildPdf({ pages: ['text'] }), contentType: 'application/pdf', profile: 'generic' });
    await extractor.extract({ bytes: buildDocx(['text']), contentType: DOCX, profile: 'generic' });
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
