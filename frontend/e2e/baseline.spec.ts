// ARCH-evidence-desk T1: the seven screens of the approach (section 7) at three widths, as they are today. Each is measured for colour
// contrast and other axe failures, sideways scroll and the number of links and buttons, and written to baseline.json.
//   npm run test:browser                  compare: fails if a contrast, axe or sideways-scroll count goes up
//   BASELINE=write npm run test:browser   write baseline.json from this run (done when the numbers are meant to change)
// Screenshots go to e2e/.artifacts/screenshots (ignored). They are for people to look at and are never compared.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { findSamples, settle, signInAs, type Persona } from './support/app.ts';
import { axeCounts, measure, WIDTHS, type Measurement } from './support/measure.ts';

const BASELINE_FILE = fileURLToPath(new URL('./baseline.json', import.meta.url));
const SHOTS = fileURLToPath(new URL('./.artifacts/screenshots/', import.meta.url));
const WRITE = process.env.BASELINE === 'write';

type Samples = Awaited<ReturnType<typeof findSamples>>;

interface Screen {
  /** The seven screens of section 7, in its order. */
  screen: string;
  part: string;
  as: Persona;
  path: (s: Samples) => string;
}

const SCREENS: Screen[] = [
  { screen: '1 IT domain review', part: 'domain-review', as: 'reviewer-security', path: (s) => `/submissions/${s.domainReviewId}/domains/security` },
  { screen: '2 Coordinator workspace', part: 'workspace', as: 'bea-lin', path: (s) => `/submissions/${s.domainReviewId}/workspace` },
  { screen: '3 Governance', part: 'governance', as: 'bea-lin', path: (s) => `/submissions/${s.governanceId}/governance` },
  { screen: '4 Work queue and domain queue', part: 'work-queue', as: 'bea-lin', path: () => '/' },
  { screen: '4 Work queue and domain queue', part: 'domain-queue', as: 'reviewer-security', path: () => '/domains' },
  { screen: '5 Request page and Home', part: 'home', as: 'sam-ortiz', path: () => '/home' },
  { screen: '5 Request page and Home', part: 'request-page', as: 'sam-ortiz', path: (s) => `/submissions/${s.submittedId}` },
  { screen: '6 Request form', part: 'request-form', as: 'sam-ortiz', path: (s) => `/submissions/${s.draftId}/edit` },
  { screen: '7 Admin editor', part: 'admin-editor', as: 'ada-park', path: () => '/admin/types/innovation' },
];

interface BaselineFile {
  note: string;
  widths: string[];
  results: Record<string, Measurement>;
}

const key = (s: Screen, width: string): string => `${s.screen} / ${s.part} @ ${width}`;
const stored: BaselineFile | null = WRITE ? null : (() => {
  try {
    return JSON.parse(readFileSync(BASELINE_FILE, 'utf8')) as BaselineFile;
  } catch {
    return null;
  }
})();
const collected: Record<string, Measurement> = {};

test.describe('baseline of today\'s screens', () => {
  let samples: Samples;
  test.beforeAll(async () => {
    samples = await findSamples();
    mkdirSync(SHOTS, { recursive: true });
  });

  for (const screen of SCREENS) {
    for (const w of WIDTHS) {
      test(`${screen.part} at ${w.name}`, async ({ page }) => {
        await page.setViewportSize({ width: w.width, height: w.height });
        await signInAs(page, screen.as);
        await page.goto(screen.path(samples));
        await settle(page);
        await page.screenshot({ path: `${SHOTS}${screen.part}-${w.name}.png`, fullPage: true });
        const m = await measure(page);
        collected[key(screen, w.name)] = m;
        if (WRITE) return;
        const was = stored?.results[key(screen, w.name)];
        expect(was, `${key(screen, w.name)} is not in baseline.json: run with BASELINE=write`).toBeDefined();
        expect(m.contrast, 'contrast failures went up').toBeLessThanOrEqual(was!.contrast);
        expect(m.otherAxe, `other axe failures went up: ${JSON.stringify(m.otherRules)}`).toBeLessThanOrEqual(was!.otherAxe);
        expect(m.sidewaysPx, 'sideways scroll went up').toBeLessThanOrEqual(was!.sidewaysPx);
      });
    }
  }

  test.afterAll(() => {
    if (!WRITE) return;
    const file: BaselineFile = {
      note: 'Written by `BASELINE=write npm run test:browser`. Counts are axe nodes (WCAG 2.0/2.1 A and AA) except sidewaysPx (page width minus window width) and links/buttons (visible). Contrast, otherAxe and sidewaysPx must not go up.',
      widths: WIDTHS.map((x) => x.name),
      results: Object.fromEntries(Object.entries(collected).sort(([a], [b]) => a.localeCompare(b))),
    };
    writeFileSync(BASELINE_FILE, `${JSON.stringify(file, null, 2)}\n`);
  });
});

// The tool is only worth trusting if it can fail: the same functions, on a page that is wrong on purpose.
test.describe('the tool can fail', () => {
  test('red text on a red background is counted as a contrast failure; dark on white is not', async ({ page }) => {
    await page.setContent('<!doctype html><html lang="en"><head><title>t</title></head><body><main><p style="color:#c00;background:#c11">Red on red</p></main></body></html>');
    expect((await axeCounts(page)).contrast).toBeGreaterThanOrEqual(1);
    await page.setContent('<!doctype html><html lang="en"><head><title>t</title></head><body><main><p style="color:#111;background:#fff">Dark on white</p></main></body></html>');
    expect((await axeCounts(page)).contrast).toBe(0);
  });

  test('a page wider than the window is counted as sideways scroll', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.setContent('<!doctype html><html lang="en"><head><title>t</title></head><body><main><div style="width:900px">wide</div></main></body></html>');
    expect((await measure(page)).sidewaysPx).toBeGreaterThan(400);
  });
});
