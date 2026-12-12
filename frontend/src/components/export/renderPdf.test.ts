/**
 * Smoke test: a document definition really becomes a PDF blob in the browser build of pdfmake, with its bundled standard
 * fonts only. The content of the definition is tested elsewhere; this only proves bytes come out.
 */
import { describe, expect, it } from 'vitest';
import { renderPdf } from './renderPdf.ts';
import { PDF_FONT, PDF_FONT_FAMILY } from './pdfStyles.ts';

describe('renderPdf', () => {
  it('produces a PDF blob (starts with %PDF) from a definition that uses only the standard font', async () => {
    const blob = await renderPdf({ info: { title: 'Smoke' }, defaultStyle: { font: PDF_FONT }, content: [{ text: 'Hello', style: 'h1' }] });
    expect(blob.type).toBe('application/pdf');
    expect(blob.size).toBeGreaterThan(200);
    const head = new TextDecoder().decode(await blob.slice(0, 5).arrayBuffer());
    expect(head).toBe('%PDF-');
    expect(Object.keys(PDF_FONT_FAMILY)).toEqual([PDF_FONT]);
  });
});
