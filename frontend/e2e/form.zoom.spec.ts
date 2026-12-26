// ARCH-all-screens S30 (b): at 390 px wide with the text at 200%, Tab through every part, the check page and the reply: the foot never covers what has
// the cursor, nothing sticks out at the sides, Continue and Send can be reached. "200%" is done two ways. (1) Chrome's own text size setting (a profile
// made for the check, default font 32 instead of 16). (2) Page zoom 200%, which is a window 195 CSS px wide at twice the pixel density. Helpers: support/form.ts.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { expect, test, type Page } from '@playwright/test';
import { useReviewApi as routeToReviewApi } from './support/domainReview.ts';
import { signIn } from './support/coordinator.ts';
import { ask, freshServer, hooks, make, note, squareOne, shapeOf } from './support/requester.ts';
import { bigTextContext, coveredByFoot, focused, PARTS, PICTURES } from './support/form.ts';

hooks('form-zoom');
test.beforeAll(freshServer);
const PHONE = [390, 844] as const;

/** The text really is twice as large: a paragraph of the page measures 2 x its size at the usual setting. */
async function textScale(page: Page): Promise<number> {
  return page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize) / 16);
}

/** Tab through the page from the top to the last button of the foot (or to 60 presses); every stop is looked at. */
async function tabAll(page: Page): Promise<{ stops: string[]; covered: string[]; hidden: string[] }> {
  const stops: string[] = [];
  const covered: string[] = [];
  const hidden: string[] = [];
  for (let i = 0; i < 60; i += 1) {
    await page.keyboard.press('Tab');
    const f = await focused(page);
    if (f.tag === 'body') break;
    stops.push(`${f.role}:${f.text || f.name}`);
    const c = await coveredByFoot(page);
    if (c) covered.push(c);
    // the cursor is inside the window, whole (a sticky bar above or below can hide it; the window's edges are checked here)
    const edge = await page.evaluate(() => {
      const r = document.activeElement!.getBoundingClientRect();
      return r.width > 0 && (r.right > innerWidth + 1 || r.left < -1) ? `${document.activeElement!.tagName} sticks out sideways (${Math.round(r.left)}-${Math.round(r.right)})` : '';
    });
    if (edge) hidden.push(edge);
    if (f.inFoot && /^(Finish later)$/.test(f.text)) break;
  }
  return { stops, covered, hidden };
}


/** Every part, the check page and the reply, walked by Tab on `page` at the size it has now; returns what was seen. */
async function walkAll(page: Page, mine: string, asked: string, tag: string, sides = true): Promise<string[]> {
  // `sides` false: the window is narrower than the 320 px the pages are made for (WCAG reflow), so what sticks out is written down, not judged; the foot is judged always.
  const edges = (what: string, list: string[]): void => (sides ? expect(list, what).toEqual([]) : note('zoom', what, list));
  const all: string[] = [];
  for (const [i, part] of PARTS.entries()) {
    await page.goto(`/submissions/${mine}/edit?step=${i + 1}`);
    await expect(page.getByRole('heading', { level: 1, name: part })).toBeVisible({ timeout: 15_000 });
    const w = await tabAll(page);
    expect(w.covered, `${tag} ${part}: under the foot`).toEqual([]);
    edges(`${tag} ${part}: sideways`, w.hidden);
    expect(w.stops.some((s) => /Continue|Back to check/.test(s)), `${tag} ${part}: Continue was reached`).toBe(true);
    edges(`${tag} ${part}: shape`, squareOne(await shapeOf(page)));
    await page.screenshot({ path: `${PICTURES}${tag}-part${i + 1}-390.png`, fullPage: true });
    all.push(`${part}:${w.stops.length}`);
  }
  await page.goto(`/submissions/${mine}/review`);
  await expect(page.getByRole('heading', { level: 1, name: 'Check and send' })).toBeVisible();
  const c = await tabAll(page);
  expect(c.covered, `${tag} check page: under the foot`).toEqual([]);
  edges(`${tag} check page: sideways`, c.hidden);
  expect(c.stops.some((s) => /Send to/.test(s)), `${tag} check page: Send was reached`).toBe(true);
  edges(`${tag} check page: shape`, squareOne(await shapeOf(page)));
  await page.screenshot({ path: `${PICTURES}${tag}-check-390.png`, fullPage: true });
  await page.goto(`/submissions/${asked}/respond`);
  await expect(page.getByRole('heading', { level: 1, name: 'Answer 1 question' })).toBeVisible({ timeout: 15_000 });
  const r = await tabAll(page);
  expect(r.covered, `${tag} reply: under the foot`).toEqual([]);
  edges(`${tag} reply: sideways`, r.hidden);
  expect(r.stops.some((s) => /Send my answers/.test(s)), `${tag} reply: Send was reached`).toBe(true);
  edges(`${tag} reply: shape`, squareOne(await shapeOf(page)));
  await page.screenshot({ path: `${PICTURES}${tag}-reply-390.png`, fullPage: true });
  return all;
}

test('390 px, Chrome text size at 200%: every part, the check page and the reply are walked by Tab, the foot never covers the cursor', async () => {
  test.setTimeout(240_000);
  const dir = mkdtempSync(`${tmpdir()}/zoom-`);
  const mine = await make('Zoomed text on four wards', true);
  const asked = await make('Zoomed reply');
  await ask(asked);
  const { context, page } = await bigTextContext(dir, PHONE, 'jamie-doe');
  try {
    await page.goto(`/submissions/${mine}/edit?step=1`);
    await expect(page.getByRole('heading', { level: 1, name: PARTS[0] })).toBeVisible({ timeout: 20_000 });
    const scale = await textScale(page);
    note('zoom', 'root text scale (1 = usual)', scale);
    expect(scale).toBeGreaterThanOrEqual(1.9);
    // What the pages do with it: the size of the heading and of a label, in CSS px, at the usual setting these are 20 and 14.
    note('zoom', 'size of the heading and of a label (px) with the root at 200%', await page.evaluate(() => [parseFloat(getComputedStyle(document.querySelector('h1')!).fontSize), parseFloat(getComputedStyle(document.querySelector('main label')!).fontSize)]));
    note('zoom', 'stops per page', await walkAll(page, mine, asked, 'bigtext'));
  } finally {
    await context.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('page zoom 200% on a 390 px phone (a window 195 CSS px wide): the same walk, the foot never covers the cursor', async ({ browser }) => {
  test.setTimeout(240_000);
  const mine = await make('Zoomed page on four wards', true);
  const asked = await make('Zoomed page reply');
  await ask(asked);
  const context = await browser.newContext({ viewport: { width: 195, height: 422 }, deviceScaleFactor: 2, baseURL: 'http://127.0.0.1:5174' });
  await routeToReviewApi(context);
  const page = await context.newPage();
  await signIn(page, 'jamie-doe');
  try {
    note('zoom', 'stops per page', await walkAll(page, mine, asked, 'zoom200', false));
  } finally {
    await context.close();
  }
});

test('the measure itself: a foot fixed to the window over a field is seen (self-test of coveredByFoot)', async ({ page }) => {
  const id = await make('Foot self-test', true);
  await page.setViewportSize({ width: 1440, height: 520 });
  await signIn(page, 'jamie-doe');
  await page.goto(`/submissions/${id}/edit?step=2`);
  await expect(page.getByRole('heading', { level: 1, name: 'Outcome' })).toBeVisible({ timeout: 15_000 });
  // a short, wide window: the foot is fixed; put the cursor on the foot's neighbour behind it by laying the foot over the first field
  const verdict = await page.evaluate(() => {
    const field = document.querySelector<HTMLElement>('main textarea, main input[type="text"]')!;
    const foot = [...document.querySelectorAll<HTMLElement>('main button')].find((b) => /^Continue/.test(b.textContent ?? ''))!.parentElement!;
    const st = getComputedStyle(foot);
    const r = field.getBoundingClientRect();
    // make the foot as tall as the window and fix it: then the field is under it
    foot.style.position = 'sticky';
    foot.style.bottom = `${innerHeight - r.bottom - 2}px`;
    foot.style.minHeight = '60px';
    field.focus({ preventScroll: true });
    return { before: st.position, field: r.top };
  });
  note('zoom', 'self-test setup', verdict);
  expect(await coveredByFoot(page)).not.toBe('');
});
