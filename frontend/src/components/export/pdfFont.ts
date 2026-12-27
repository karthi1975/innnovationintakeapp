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

const GIVE_UP_AFTER_MS = 5000;

async function fetchOne(name: string, url: string, signal: AbortSignal): Promise<[string, string] | null> {
  const res = await fetch(url, { signal });
  if (!res.ok) return null;
  const bytes = new Uint8Array(await res.arrayBuffer());
  return isTrueType(bytes) ? [name, base64(bytes)] : null;
}

/** The font, or null when it could not be loaded in about five seconds (the caller then makes the old Helvetica PDF). A failure is not remembered, so the next PDF tries again. */
export async function loadPdfFont(): Promise<PdfFont | null> {
  if (loaded) return loaded;
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), GIVE_UP_AFTER_MS);
  const gaveUp = new Promise<null>((resolve) => stop.signal.addEventListener('abort', () => resolve(null)));
  try {
    const both = Promise.all(Object.entries(FILES).map(([name, url]) => fetchOne(name, url, stop.signal)));
    const got = await Promise.race([both, gaveUp]);
    if (got === null || got.some((g) => g === null)) return null;
    loaded = {
      files: Object.fromEntries(got as [string, string][]),
      family: { [PDF_FONT_ROBOTO]: { normal: 'Roboto-Regular.ttf', bold: 'Roboto-Medium.ttf', italics: 'Roboto-Regular.ttf', bolditalics: 'Roboto-Medium.ttf' } },
    };
    return loaded;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    stop.abort();
  }
}
