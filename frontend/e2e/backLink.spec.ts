// The way back, pressed by keyboard while the request's page is still reading (a slow answer) and just after it arrived. The press must reach the link:
// a heading that takes focus late leaves the person on the page, with Enter doing nothing (found by queues.spec.ts check 5, one run in several).
import { expect, test, type Page } from '@playwright/test';
import { startReviewApi, useReviewApi } from './support/domainReview.ts';
import { focusRing, openQueue, QUEUE_SIZES, rows } from './support/queues.ts';

let stopApi: () => void = () => undefined;
test.beforeAll(async () => {
  stopApi = await startReviewApi();
});
test.afterAll(() => stopApi());
test.beforeEach(async ({ context }) => useReviewApi(context));

const slowReads = async (page: Page): Promise<void> => {
  await page.route((u) => /^\/api\/submissions\/[^/]+(\/workspace|\/domains\/[^/]+)?$/.test(u.pathname), async (route) => {
    await new Promise((r) => setTimeout(r, 700));
    await route.fallback();
  });
};

/** Every element that gets focus from now on, in order. */
const watchFocus = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const seen: string[] = [];
    (window as never as { __focus: string[] }).__focus = seen;
    document.addEventListener('focusin', (e) => seen.push((e.target as Element).tagName), true);
  });

for (const [who, path, label, loading] of [
  ['bea-lin', '/', /‹ Work queue/, 'Loading the request…'],
  ['reviewer-security', '/domains', /‹ Domain queue/, 'Loading the review…'],
] as const) {
  test(`${path}: the way back keeps focus while the page arrives, and Enter goes back`, async ({ page }) => {
    await openQueue(page, who, QUEUE_SIZES.laptop, path);
    await slowReads(page);
    await rows(page).first().focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/submissions\//);
    const back = page.getByRole('link', { name: label });
    await back.waitFor();
    await expect(page.getByText(loading)).toBeVisible();
    await watchFocus(page);
    await back.focus();
    await expect(page.getByText(loading)).toHaveCount(0);
    await page.waitForTimeout(300);
    expect((await focusRing(page)).text, 'focus is still on the way back').toMatch(label);
    expect(await page.evaluate(() => (window as never as { __focus: string[] }).__focus), 'the heading never took it').not.toContain('H1');
    await page.keyboard.press('Enter');
    await rows(page).first().waitFor({ timeout: 5000 });
  });
}
