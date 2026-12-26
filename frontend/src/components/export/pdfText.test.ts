/** M3 (QA-full-review-2026-12-23): what the PDF really prints for ≥, ≤, → and names with accents. The page content is read back out of the PDF bytes. */
import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { renderPdf } from './renderPdf.ts';
import { PDF_FONT } from './pdfStyles.ts';

/** The text the PDF draws, as the bytes of the font's own encoding (hex strings in the page stream: one per word) read as Latin-1 characters. */
async function printed(text: string): Promise<string> {
  const blob = await renderPdf({ defaultStyle: { font: PDF_FONT }, content: [{ text }] });
  const raw = Buffer.from(await blob.arrayBuffer());
  const out: string[] = [];
  let at = 0;
  for (;;) {
    const s = raw.indexOf('stream', at);
    if (s < 0) break;
    const start = raw[s + 6] === 0x0d ? s + 8 : s + 7;
    const end = raw.indexOf('endstream', start);
    try {
      const page = inflateSync(raw.subarray(start, end)).toString('latin1');
      for (const run of page.matchAll(/\[([^\]]*)\]\s*TJ/g))
        for (const m of (run[1] ?? '').matchAll(/<([0-9a-fA-F]+)>/g)) out.push(Buffer.from(m[1] ?? '', 'hex').toString('latin1'));
    } catch {
      // not a compressed stream
    }
    at = end + 9;
  }
  return out.join('');
}

describe('what the PDF prints', () => {
  it('prints ≥, ≤ and → as signs the font has, never as a wrong character', async () => {
    const got = await printed('At least 5 ≥ 3, at most 2 ≤ 4, then → next');
    expect(got).toContain('>=');
    expect(got).toContain('<=');
    expect(got).toContain('->');
  });

  it('prints names with accents the font has as they are written', async () => {
    const got = await printed('José Müller, Zoë Núñez, François Ångström');
    for (const w of ['José', 'Müller', 'Zoë', 'Núñez', 'François', 'Ångström']) expect(got).toContain(w);
  });

  it('prints letters the font does not have as their plain letter, not a wrong character', async () => {
    const got = await printed('Łukasz Čapek, Şahin Őrs, Dvořák');
    for (const w of ['Lukasz', 'Capek', 'Sahin', 'Ors', 'Dvorák']) expect(got).toContain(w);
  });

  it('leaves ordinary text alone', async () => {
    const got = await printed('Plain words, 12 items.');
    for (const w of ['Plain', 'words,', '12', 'items.']) expect(got).toContain(w);
  });
});
