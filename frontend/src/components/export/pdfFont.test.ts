/** K5: names and text in extended Latin, Greek and Cyrillic print as typed and are searchable; what the font lacks stays readable and is said once. */
import { readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { TDocumentDefinitions } from 'pdfmake/interfaces';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetPdfFontForTests } from './pdfFont.ts';
import { readBackPdf } from './pdfReadBack.ts';
import { renderPdf } from './renderPdf.ts';

const FONTS = join(process.cwd(), 'src/assets/fonts/roboto');
const fetched: string[] = [];
beforeEach(() => {
  resetPdfFontForTests();
  fetched.length = 0;
  vi.stubGlobal('fetch', async (url: string) => {
    fetched.push(String(url));
    return new Response(readFileSync(join(FONTS, basename(String(url).split('?')[0] ?? ''))));
  });
});
afterEach(() => vi.unstubAllGlobals());

const read = async (text: string, extra: Partial<TDocumentDefinitions> = {}) =>
  readBackPdf(await renderPdf({ defaultStyle: { font: 'Helvetica' }, content: [{ text }], ...extra }));
const NOTICE = 'Some characters could not be printed and show as ?.';

describe('what the PDF prints', () => {
  it('prints extended Latin (Polish, Czech, Turkish, Vietnamese, Romanian) as typed', async () => {
    const said = 'Łukasz Čapek Şahin Nguyễn Việt Dvořák Ștefan İstanbul ığ Őrs';
    const got = await read(said);
    expect(got.text).toBe(said.replace(/ /g, ' '));
    expect(got.text).not.toContain('?');
  });

  it('prints Greek and Cyrillic as typed', async () => {
    const said = 'Ελληνικά Αθήνα Привет, мир Київ Ђорђе';
    expect((await read(said)).text).toBe(said);
  });

  it('prints the signs the font has as they are, and an arrow it lacks as ->', async () => {
    expect((await read('5 ≥ 3, 2 ≤ 4, 1 ≠ 2, 10 € • x — y')).text).toBe('5 ≥ 3, 2 ≤ 4, 1 ≠ 2, 10 € • x — y');
    expect((await read('a → b')).text).toBe('a -> b');
  });

  it('is searchable and copyable: the font carries its text map', async () => {
    expect((await read('Łukasz')).searchableFonts).toBeGreaterThan(0);
  });

  it('bold is a different face from the regular one', async () => {
    const got = await readBackPdf(await renderPdf({ defaultStyle: { font: 'Helvetica' }, content: [{ text: 'Title', bold: true }, { text: 'Body' }] }));
    expect(new Set(got.fontsUsed).size).toBe(2);
  });

  it('writes what the font still lacks (Arabic, Hebrew, Chinese, emoji) as ?, never a wrong letter, and says so in one line', async () => {
    const got = await read('Ali مرحبا Dan שלום Li 中文 ok 😀');
    expect(got.text).toContain('Ali ????? Dan ???? Li ?? ok ?');
    expect(got.text.split(NOTICE)).toHaveLength(2);
  });

  it('adds no such line when nothing was lost', async () => {
    expect((await read('Łukasz Čapek')).text).not.toContain('could not be printed');
  });

  it('writes the footer in the font too (a function in the definition)', async () => {
    const got = await read('x', { footer: () => ({ text: 'Exported by Łukasz Ñandú' }) });
    expect(got.text).toContain('Exported by Łukasz Ñandú');
  });
});

describe('when the font cannot be loaded', () => {
  it('the export still works and gives the old output: Helvetica, Łukasz as Lukasz, other scripts as ?', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new Error('offline');
    });
    resetPdfFontForTests();
    const got = await read('Łukasz José 中');
    expect(got.text).toContain('Lukasz José ?');
    expect(got.searchableFonts).toBe(0);
  });

  it('a reply that is not a font gives the old output too', async () => {
    vi.stubGlobal('fetch', async () => new Response('not a font'));
    resetPdfFontForTests();
    expect((await read('Łukasz')).text).toContain('Lukasz');
  });
});

describe('the font loads only when a PDF is made, once', () => {
  it('asks for the two font files at the first PDF and not again', async () => {
    expect(fetched).toHaveLength(0);
    await read('a');
    expect(fetched.map((u) => basename(u).replace(/-[\w]{8}(?=\.ttf)/, '')).sort()).toEqual(['Roboto-Medium.ttf', 'Roboto-Regular.ttf']);
    await read('b');
    expect(fetched).toHaveLength(2);
  });
});

describe('a font that never arrives', () => {
  it('gives up after about five seconds and the PDF is made in Helvetica; the next PDF tries again', async () => {
    vi.useFakeTimers();
    try {
      let calls = 0;
      vi.stubGlobal('fetch', (url: string) => {
        calls += 1;
        if (calls <= 2) return new Promise<Response>(() => undefined);
        return Promise.resolve(new Response(readFileSync(join(FONTS, basename(String(url).split('?')[0] ?? '')))));
      });
      const { loadPdfFont } = await import('./pdfFont.ts');
      const first = loadPdfFont();
      await vi.advanceTimersByTimeAsync(5100);
      expect(await first).toBeNull();
      expect(calls).toBe(2); // both files asked at once
      const second = await loadPdfFont();
      expect(second).not.toBeNull();
      expect(calls).toBe(4);
      await loadPdfFont();
      expect(calls).toBe(4); // success is kept
    } finally {
      vi.useRealTimers();
    }
  });

  it('a failed answer is not remembered either', async () => {
    let ok = false;
    vi.stubGlobal('fetch', async (url: string) => (ok ? new Response(readFileSync(join(FONTS, basename(String(url).split('?')[0] ?? '')))) : new Response('no', { status: 404 })));
    const { loadPdfFont } = await import('./pdfFont.ts');
    expect(await loadPdfFont()).toBeNull();
    ok = true;
    expect(await loadPdfFont()).not.toBeNull();
  });
});
