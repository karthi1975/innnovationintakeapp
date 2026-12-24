// ARCH-evidence-desk T11 in real Chrome: what jsdom cannot see. Two panes start at 1024 x 660 (not 600), in CSS and in tab stops alike; in two
// panes each pane scrolls on its own and the sign-off area is fixed and at most 40% of the window; the pane scrolls by the amount that grew
// above the box in use; and the typing is in the same elements on both sides of the breakpoint. The page under test is
// `support/desk.html`: the desk with plain content.
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';

const SHOTS = fileURLToPath(new URL('./.artifacts/screenshots/', import.meta.url));
const URL_ = '/e2e/support/desk.html';

const open = async (page: Page, width: number, height: number): Promise<void> => {
  await page.setViewportSize({ width, height });
  await page.goto(URL_);
  await page.getByRole('textbox', { name: 'Answer' }).waitFor();
};

const box = async (page: Page, testId: string) => {
  const b = await page.getByTestId(testId).boundingBox();
  if (!b) throw new Error(`${testId} is not on screen`);
  return b;
};
const overflowY = (page: Page, region: string) =>
  page.getByRole('region', { name: region }).locator('[data-pane-body]').evaluate((el) => getComputedStyle(el).overflowY);
const columns = (page: Page) =>
  page.getByRole('region', { name: 'The request' }).evaluate((el) => getComputedStyle(el.parentElement!).gridTemplateColumns.split(' ').length);

test.describe('review desk', () => {
  test.beforeAll(() => mkdirSync(SHOTS, { recursive: true }));

  test('is one column at 1024 x 659 and two panes at 1024 x 660: in CSS and in tab stops', async ({ page }) => {
    await open(page, 1024, 659);
    expect(await columns(page)).toBe(1);
    expect(await overflowY(page, 'Security review')).toBe('visible');
    expect(await page.locator('[data-pane-body][tabindex]').count()).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight)).toBe(true);

    await page.setViewportSize({ width: 1024, height: 660 });
    expect(await columns(page)).toBe(2);
    await expect(page.getByRole('group', { name: 'Security review' })).toHaveAttribute('tabindex', '0');
    expect(await overflowY(page, 'Security review')).toBe('auto');
    expect(await overflowY(page, 'The request')).toBe('auto');
    await expect(page.getByRole('group', { name: 'Security review' })).toHaveAttribute('tabindex', '0');
    // the window itself no longer scrolls: the panes do
    expect(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 1)).toBe(true);
    // and Tab visits the work pane, then the box, and the sign-off area is reachable after the questions
    const order: string[] = [];
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Tab');
      order.push(await page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent ?? ''));
    }
    expect(order.indexOf('Answer')).toBeGreaterThanOrEqual(0);
    expect(order.indexOf('Note')).toBeGreaterThan(order.indexOf('Answer'));

    await page.setViewportSize({ width: 1024, height: 659 });
    expect(await columns(page)).toBe(1);
    // the tab stops follow the window through the media query listener, a moment after the CSS
    await expect(page.locator('[data-pane-body][tabindex]')).toHaveCount(0);
  });

  test('in two panes the sign-off area is fixed under the work pane, at most 40% of the window, and scrolls inside itself', async ({ page }) => {
    await open(page, 1440, 900);
    await page.evaluate(() => window.deskSignOff(2000));
    const area = page.getByTestId('signoff').locator('xpath=..');
    const { height, scrollHeight, clientHeight, overflow } = await area.evaluate((el) => ({ height: el.getBoundingClientRect().height, scrollHeight: el.scrollHeight, clientHeight: el.clientHeight, overflow: getComputedStyle(el).overflowY }));
    expect(overflow).toBe('auto');
    expect(height).toBeLessThanOrEqual(900 * 0.4 + 1);
    expect(scrollHeight).toBeGreaterThan(clientHeight);
    // it sits at the bottom of the window and the work pane above it still has room
    const a = await box(page, 'signoff');
    expect(a.y).toBeGreaterThan(900 * 0.5);
    const work = await page.getByRole('region', { name: 'Security review' }).locator('[data-pane-body]').boundingBox();
    expect(work!.height).toBeGreaterThan(150);
    await page.screenshot({ path: `${SHOTS}review-desk-1440.png` });
  });

  test('the pane scrolls by the amount that grew above the box in use, so the box stays still', async ({ page }) => {
    await open(page, 1440, 900);
    const pane = page.getByRole('region', { name: 'Security review' }).locator('[data-pane-body]');
    await pane.evaluate((el) => (el.scrollTop = 150));
    const answer = page.getByTestId('answer');
    await answer.focus();
    const before = await box(page, 'answer');
    const scrollBefore = await pane.evaluate((el) => el.scrollTop);
    await page.evaluate(() => window.deskGrow(120));
    await page.waitForFunction(() => (document.querySelector('[data-testid="above"]') as HTMLElement).offsetHeight === 120);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const after = await box(page, 'answer');
    const scrollAfter = await pane.evaluate((el) => el.scrollTop);
    expect(Math.abs(after.y - before.y), 'the box did not move on screen').toBeLessThanOrEqual(1);
    expect(Math.abs(scrollAfter - scrollBefore - 120), 'the pane scrolled by what grew').toBeLessThanOrEqual(1);
    await page.evaluate(() => window.deskGrow(-120));
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const back = await box(page, 'answer');
    expect(Math.abs(back.y - before.y)).toBeLessThanOrEqual(1);
  });

  test('without focus in the pane, growth above scrolls nothing by hand (the page behaves as any page)', async ({ page }) => {
    await open(page, 1440, 900);
    const pane = page.getByRole('region', { name: 'Security review' }).locator('[data-pane-body]');
    await pane.evaluate((el) => (el.scrollTop = 0));
    await page.evaluate(() => window.deskGrow(120));
    expect(await pane.evaluate((el) => el.scrollTop)).toBe(0);
  });

  test('the typing is in the same elements, with its text and cursor, on both sides of the breakpoint', async ({ page }) => {
    await open(page, 1440, 900);
    await page.getByTestId('answer').evaluate((el) => ((el as unknown as { mine: boolean }).mine = true));
    await page.getByTestId('note').evaluate((el) => ((el as unknown as { mine: boolean }).mine = true));
    await page.getByTestId('answer').fill('The vendor stores no patient data.');
    await page.getByTestId('note').fill('Signed off.');
    await page.getByTestId('answer').evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(4, 10));
    await page.getByTestId('note').focus();
    await page.getByTestId('note').evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(2, 2));
    const state = () =>
      page.evaluate(() => {
        const a = document.querySelector('[data-testid="answer"]') as HTMLTextAreaElement;
        const n = document.querySelector('[data-testid="note"]') as HTMLTextAreaElement;
        return { aMine: (a as unknown as { mine?: boolean }).mine === true, nMine: (n as unknown as { mine?: boolean }).mine === true, a: [a.value, a.selectionStart, a.selectionEnd], n: [n.value, n.selectionStart, n.selectionEnd], focus: document.activeElement === n };
      });
    const expected = { aMine: true, nMine: true, a: ['The vendor stores no patient data.', 4, 10], n: ['Signed off.', 2, 2], focus: true };
    for (const [w, h] of [[800, 900], [1440, 900], [1440, 640], [1440, 900], [390, 800], [1440, 900]] as const) {
      await page.setViewportSize({ width: w, height: h });
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      expect(await state(), `${w} x ${h}`).toEqual(expected);
    }
  });

  test('one column at 390: nothing scrolls inside anything, nothing is fixed', async ({ page }) => {
    await open(page, 390, 800);
    expect(await columns(page)).toBe(1);
    for (const region of ['The request', 'Security review']) expect(await overflowY(page, region)).toBe('visible');
    const pos = await page.getByTestId('signoff').locator('xpath=..').evaluate((el) => getComputedStyle(el).position);
    expect(pos).toBe('static');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `${SHOTS}review-desk-390.png`, fullPage: true });
  });
});
