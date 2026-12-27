/** Review of K5: line breaks and tabs, invisible characters, lost marks, header and footer, thin spaces, ligatures, and the same words in both fonts. */
import { readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { TDocumentDefinitions } from 'pdfmake/interfaces';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { helveticaHas, robotoHas } from './pdfCoverage.ts';
import { resetPdfFontForTests } from './pdfFont.ts';
import { readBackPdf } from './pdfReadBack.ts';
import { pdfSafeText } from './pdfText.ts';
import { LOST_CHARACTERS_NOTICE, renderPdf } from './renderPdf.ts';
import { documentPdfDefinition } from './documentPdf.ts';
import { requestPdfDefinition, type RequestExport } from './requestExport.ts';

const FONTS = join(process.cwd(), 'src/assets/fonts/roboto');
const withFont = (): void => void vi.stubGlobal('fetch', async (url: string) => new Response(readFileSync(join(FONTS, basename(String(url).split('?')[0] ?? '')))));
const withoutFont = (): void => void vi.stubGlobal('fetch', async () => new Response('no', { status: 404 }));
beforeEach(() => {
  resetPdfFontForTests();
  withFont();
});
afterEach(() => vi.unstubAllGlobals());

const meta = { reference: 'INN-1', requestTitle: 'T', sample: false, exportedBy: 'Sam Ortiz', exportedOn: '2026-03-10T09:00:00.000Z' };
const request = (): RequestExport => ({
  reference: 'INN-1',
  title: 'INN-1 Shorter waits',
  subtitle: 'Innovation',
  sample: false,
  sections: [
    {
      heading: 'Your answers',
      lines: [
        { kind: 'field', label: 'What problem does it solve', text: 'First paragraph about waits.\n\nSecond paragraph about cost.' },
        { kind: 'field', label: 'Systems', text: 'Name\tOwner\nEpic\tIT\nOffice\tFinance' },
      ],
    },
  ],
});
const NOT_PRINTED = LOST_CHARACTERS_NOTICE;

describe('line breaks and tabs', () => {
  it.each([robotoHas, helveticaHas])('pass through whatever the font, and are not lost', (has) => {
    let lost = 0;
    expect(pdfSafeText('a\nb\r\nc\td', has, () => (lost += 1))).toBe('a\nb\r\nc\td');
    expect(lost).toBe(0);
  });

  it('a real request PDF with a two-paragraph answer and a table answer shows no ? and no notice', async () => {
    const got = (await readBackPdf(await renderPdf(requestPdfDefinition(request(), meta)))).text;
    expect(got).toContain('First paragraph about waits.');
    expect(got).toContain('Second paragraph about cost.');
    expect(got).not.toContain('?');
    expect(got).not.toContain(NOT_PRINTED);
  });

  it('the same words are printed in Roboto and in Helvetica', async () => {
    const roboto = (await readBackPdf(await renderPdf(requestPdfDefinition(request(), meta)))).text;
    resetPdfFontForTests();
    withoutFont();
    const helvetica = (await readBackPdf(await renderPdf(requestPdfDefinition(request(), meta)))).text;
    expect(helvetica).toBe(roboto);
  });
});

describe('invisible characters and marks', () => {
  it('emoji selectors, joiners, direction marks and zero-width characters are dropped without ?', () => {
    let lost = 0;
    expect(pdfSafeText('a\u200b\u200c\u200d\u200e\u200f\u2060\ufe0f\ufeffb\u202a\u202c', robotoHas, () => (lost += 1))).toBe('ab');
    expect(pdfSafeText('a\u200d\ufe0fb', helveticaHas, () => (lost += 1))).toBe('ab');
    expect(lost).toBe(0);
  });

  it('U+2028 and U+2029 become a line break', () => {
    expect(pdfSafeText('a\u2028b\u2029c', robotoHas)).toBe('a\nb\nc');
    expect(pdfSafeText('a\u2028b\u2029c', helveticaHas)).toBe('a\nb\nc');
  });

  it('thin, en and em spaces are spaces in the Helvetica fallback', () => {
    expect(pdfSafeText('a\u2009b\u2002c\u2003d', helveticaHas)).toBe('a b c d');
  });

  it('a mark with no ready-made letter that is dropped counts as lost', () => {
    let lost = 0;
    const out = pdfSafeText('x\u0302 m\u0304 \u1f00', robotoHas, () => (lost += 1));
    expect(out).not.toContain('?');
    expect(lost).toBe(3);
  });
});

describe('the notice', () => {
  it('is shown when a character was lost only in the footer, once', async () => {
    const definition: TDocumentDefinitions = { content: [{ text: 'Body' }], footer: (page, pages) => ({ text: `Page ${page} of ${pages} \u2318` }) };
    const got = (await readBackPdf(await renderPdf(definition))).text;
    expect(got.split(NOT_PRINTED).length - 1).toBe(1);
  });

  it('is shown when a character was lost only in the header', async () => {
    const definition: TDocumentDefinitions = { content: [{ text: 'Body' }], header: () => ({ text: 'Top \u2318' }) };
    expect((await readBackPdf(await renderPdf(definition))).text).toContain(NOT_PRINTED);
  });

  it('is not shown when the footer is fine', async () => {
    const definition: TDocumentDefinitions = { content: [{ text: 'Body' }], footer: (page) => ({ text: `Page ${page}` }) };
    expect((await readBackPdf(await renderPdf(definition))).text).not.toContain(NOT_PRINTED);
  });
});

describe('reading a PDF back', () => {
  it('reads ligatures as the letters they stand for', async () => {
    const got = (await readBackPdf(await renderPdf({ content: [{ text: 'office benefit conflict file flow' }] }))).text;
    expect(got).toBe('office benefit conflict file flow');
  });
});

describe('Western text reads back the same in both fonts, for every PDF the app makes', () => {
  const western = 'Caf\u00e9 \u201cquoted\u201d \u2014 \u20ac10,000 \u2022 100% (a/b)\nSecond line\tTabbed\n\nNew paragraph.';
  const snapshot = {
    requirementId: 'lbc',
    seq: 2,
    issuedBy: 'x',
    issuedAt: '2026-03-04T15:00:00.000Z',
    definitionVersion: 1,
    sourceHash: 'abc',
    missingSectionIds: [],
    model: {
      title: 'Lean Business Case',
      missingSectionIds: [],
      sections: [
        { id: 'p', heading: 'Problem', group: 'Why', empty: false, blocks: [{ kind: 'text', text: western }] },
        {
          id: 'c',
          heading: 'Costs',
          group: 'What',
          empty: false,
          blocks: [
            {
              kind: 'table',
              columns: ['Year', 'Cost'],
              rows: [
                ['1', '$10,000'],
                ['2', western],
              ],
            },
          ],
        },
      ],
    },
  } as unknown as Parameters<typeof documentPdfDefinition>[0];
  const definitions = (): Record<string, TDocumentDefinitions> => ({
    request: requestPdfDefinition(
      { ...request(), sections: [{ heading: 'Summary for the committee', lines: [{ kind: 'field', label: 'Confirmed summary', text: western, note: 'Confirmed by Bea' }] }] },
      meta,
    ),
    document: documentPdfDefinition(snapshot, meta),
  });
  it.each(['request', 'document'])('%s', async (name) => {
    const roboto = (await readBackPdf(await renderPdf(definitions()[name] as TDocumentDefinitions))).text;
    resetPdfFontForTests();
    withoutFont();
    const helvetica = (await readBackPdf(await renderPdf(definitions()[name] as TDocumentDefinitions))).text;
    expect(roboto).toContain('Second line');
    expect(roboto).not.toContain(NOT_PRINTED);
    expect(helvetica).toBe(roboto);
  });
});
