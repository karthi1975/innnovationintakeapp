// The PDF's own font: Roboto Regular and Medium (the bold), with Latin, extended Latin, Greek and Cyrillic (assets/fonts/roboto, SIL Open Font License).
// It is fetched from the site's own address only when a PDF is made, never at page load, and kept for the next one. When it cannot be had (offline,
// a wrong reply) nothing fails: the PDF is made in Helvetica, as before.
import type { TFontDictionary } from 'pdfmake/interfaces';
import mediumUrl from '../../assets/fonts/roboto/Roboto-Medium.ttf?url';
import regularUrl from '../../assets/fonts/roboto/Roboto-Regular.ttf?url';

export const PDF_FONT_ROBOTO = 'Roboto';

export interface PdfFont {
  /** File name to base64 content, for pdfmake's virtual file system. */
  files: Record<string, string>;
  family: TFontDictionary;
}

const FILES = { 'Roboto-Regular.ttf': regularUrl, 'Roboto-Medium.ttf': mediumUrl } as const;

const base64 = (bytes: Uint8Array): string => {
  let out = '';
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out);
};

/** A TrueType file starts with 0x00010000 (or "true"). A reply that is a page of words is not one. */
const isTrueType = (b: Uint8Array): boolean => b.length > 1000 && ((b[0] === 0 && b[1] === 1 && b[2] === 0 && b[3] === 0) || String.fromCharCode(...b.subarray(0, 4)) === 'true');

let loaded: PdfFont | null = null;

export function resetPdfFontForTests(): void {
  loaded = null;
}

/** The font, or null when it could not be loaded (the caller then makes the old Helvetica PDF). */
export async function loadPdfFont(): Promise<PdfFont | null> {
  if (loaded) return loaded;
  try {
    const files: Record<string, string> = {};
    for (const [name, url] of Object.entries(FILES)) {
      const res = await fetch(url);
      if (!res.ok) return null;
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (!isTrueType(bytes)) return null;
      files[name] = base64(bytes);
    }
    loaded = {
      files,
      family: { [PDF_FONT_ROBOTO]: { normal: 'Roboto-Regular.ttf', bold: 'Roboto-Medium.ttf', italics: 'Roboto-Regular.ttf', bolditalics: 'Roboto-Medium.ttf' } },
    };
    return loaded;
  } catch {
    return null;
  }
}
