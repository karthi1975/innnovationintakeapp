// Turns a document definition into a PDF blob in the browser. pdfmake is loaded on first use (dynamic import), so it is
// a separate chunk and never part of the main bundle. Fonts are the standard ones that ship inside the package.
import type { TDocumentDefinitions } from 'pdfmake/interfaces';
import { pdfSafe } from './pdfText.ts';
import { PDF_FONT_FAMILY } from './pdfStyles.ts';

export async function renderPdf(definition: TDocumentDefinitions): Promise<Blob> {
  const [pdfMake, helvetica] = await Promise.all([import('pdfmake/build/pdfmake'), import('pdfmake/build/standard-fonts/Helvetica')]);
  const lib = 'default' in pdfMake && pdfMake.default ? (pdfMake.default as typeof pdfMake) : pdfMake;
  const container = (helvetica as { default?: unknown }).default ?? helvetica;
  lib.addFontContainer(container as Parameters<typeof lib.addFontContainer>[0]);
  lib.setFonts(PDF_FONT_FAMILY);
  return lib.createPdf(pdfSafe(definition)).getBlob();
}
