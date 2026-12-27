// Turns a document definition into a PDF blob in the browser. pdfmake is loaded on first use (dynamic import), so it is
// a separate chunk and never part of the main bundle. The text is set in Roboto (pdfFont.ts), fetched when the first PDF is made; if that cannot be
// had, in Helvetica, one of the standard fonts that ship inside the package.
import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces';
import { helveticaHas, robotoHas } from './pdfCoverage.ts';
import { loadPdfFont, PDF_FONT_ROBOTO } from './pdfFont.ts';
import { PDF_FONT_FAMILY } from './pdfStyles.ts';
import { pdfSafe } from './pdfText.ts';

export const LOST_CHARACTERS_NOTICE = 'Some characters could not be printed and show as ?.';

export async function renderPdf(definition: TDocumentDefinitions): Promise<Blob> {
  const [pdfMake, helvetica, font] = await Promise.all([import('pdfmake/build/pdfmake'), import('pdfmake/build/standard-fonts/Helvetica'), loadPdfFont()]);
  const lib = 'default' in pdfMake && pdfMake.default ? (pdfMake.default as typeof pdfMake) : pdfMake;
  const container = (helvetica as { default?: unknown }).default ?? helvetica;
  lib.addFontContainer(container as Parameters<typeof lib.addFontContainer>[0]);
  let lost = 0;
  const safe = pdfSafe(definition, font ? robotoHas : helveticaHas, () => (lost += 1));
  const content: Content[] = Array.isArray(safe.content) ? [...safe.content] : [safe.content];
  if (lost > 0) content.push({ text: LOST_CHARACTERS_NOTICE, style: 'meta', margin: [0, 8, 0, 0] });
  let made: TDocumentDefinitions = { ...safe, content };
  if (font) {
    lib.addVirtualFileSystem(font.files);
    lib.setFonts({ ...PDF_FONT_FAMILY, ...font.family });
    made = { ...made, defaultStyle: { ...made.defaultStyle, font: PDF_FONT_ROBOTO } };
  } else {
    lib.setFonts(PDF_FONT_FAMILY);
  }
  return lib.createPdf(made).getBlob();
}
