// Fonts and styles shared by every PDF. Only pdfmake's bundled standard fonts (Helvetica): no remote fonts, no images.
import type { StyleDictionary, TFontDictionary } from 'pdfmake/interfaces';

export const PDF_FONT = 'Helvetica';

export const PDF_FONT_FAMILY: TFontDictionary = {
  Helvetica: { normal: 'Helvetica', bold: 'Helvetica-Bold', italics: 'Helvetica-Oblique', bolditalics: 'Helvetica-BoldOblique' },
};

/** `h1` is the one title, `h2` a section, `h3` a part of a section. The page order of headings never skips a level. */
export const PDF_STYLES: StyleDictionary = {
  h1: { fontSize: 18, bold: true, margin: [0, 0, 0, 6] },
  h2: { fontSize: 13, bold: true, margin: [0, 12, 0, 4] },
  h3: { fontSize: 11, bold: true, margin: [0, 8, 0, 3] },
  meta: { fontSize: 9, color: '#444444', margin: [0, 0, 0, 2] },
  label: { fontSize: 9, color: '#444444', margin: [0, 4, 0, 0] },
  banner: { fontSize: 10, bold: true, margin: [0, 6, 0, 6] },
  th: { bold: true, fillColor: '#eeeeee' },
};

export const PDF_DEFAULT_STYLE = { font: PDF_FONT, fontSize: 10, lineHeight: 1.2 } as const;
