// ARCH-all-screens S29, acceptance: the reply on one page and the receipt, in real Chrome at 1440, 768, 390 and 320 (and 1024): no axe failure, no sideways
// scroll, one red button, the foot never over a field, nothing cut off; the walk (blocked press marks each missing question, a reply sent, the receipt
// opened again after a reload, a second round with an empty reply and the first round in one closed fold). Helpers: support/requester.ts.
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { ask, asRequester, DESK, FIVE, freshServer, hooks, make, note, shapeOf, squareOne } from './support/requester.ts';

hooks('reply-look');
const PICTURES = process.env['REPLY_PICTURES'] ?? fileURLToPath(new URL('./.artifacts/', import.meta.url));
let id = '';
test.beforeAll(async () => {
  await freshServer();
  id = await make('Asked again about a ward whiteboard');
  await ask(id);
});

/** No field of the page is under the foot: the button sits after the last question. */
async function footClear(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const send = [...document.querySelectorAll<HTMLElement>('main button')].find((b) => /^Send my answers/.test(b.textContent ?? ''));
    if (!send) return ['no Send button'];
    const foot = send.getBoundingClientRect();
    const out: string[] = [];
    for (const q of document.querySelectorAll<HTMLElement>('main [data-question-id]')) {
      const r = q.getBoundingClientRect();
      if (r.height > 0 && r.bottom > foot.top + 1 && r.top < foot.bottom - 1 && r.left < foot.right && r.right > foot.left) out.push(q.dataset['questionId']!);
    }
    return out;
  });
}

for (const size of [...FIVE]) {
  test(`reply page at ${size[0]}: no axe failure, no sideways scroll, one red button, the foot over no field`, async ({ page }) => {
    await asRequester(page, `/submissions/${id}/respond`, size);
    await expect(page.getByRole('heading', { level: 1, name: 'Answer 1 question' })).toBeVisible();
    const s = await shapeOf(page);
    note(`reply-${size[0]}`, 'shape', s);
    expect(squareOne(s)).toEqual([]);
    // Blocked, Send is not red (it looks unavailable); never more than one red button.
    expect(s.red.length).toBeLessThanOrEqual(1);
    expect(await footClear(page)).toEqual([]);
    await page.screenshot({ path: `${PICTURES}reply-${size[0]}.png`, fullPage: true });
  });
}

test('the walk: a blocked press marks the missing question, the reply is sent, the receipt is there again after a reload, a second round is empty', async ({ page }) => {
  await asRequester(page, `/submissions/${id}/respond`, DESK);
  const box = page.getByRole('textbox', { name: /Your response to the/ });
  await expect(page.getByText('Answer every question to send.')).toBeVisible();
  // Unavailable but focusable: Playwright would wait for it to be enabled, so the press is forced.
  await page.getByRole('button', { name: 'Send my answers to Bea Lin' }).click({ force: true });
  await expect(page.getByText('Error:', { exact: true })).toHaveCount(1);
  await expect(box).toBeFocused();
  const old = await page.getByRole('textbox', { name: /benefit from the solution/ }).inputValue();
  expect(old.length).toBeGreaterThan(0);
  await box.fill('Pilot on 4 West.');
  await expect(page.getByText('Saved')).toBeVisible();
  await page.getByRole('button', { name: 'Send my answers to Bea Lin' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Your answers were sent' })).toBeVisible();
  note('walk', 'receipt', await shapeOf(page));
  await page.screenshot({ path: `${PICTURES}sent-1440.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: `${PICTURES}sent-390.png`, fullPage: true });
  for (const size of FIVE) {
    await page.setViewportSize({ width: size[0], height: size[1] });
    await page.goto(page.url());
    await expect(page.getByRole('heading', { level: 1, name: 'Your answers were sent' })).toBeVisible();
    expect(squareOne(await shapeOf(page)), `receipt at ${size[0]}`).toEqual([]);
  }
  await expect(page.getByText('Reference number')).toBeVisible();
  await expect(page.getByRole('button', { name: 'See this request' })).toBeVisible();
  await ask(id, 'And who reads the result?');
  await asRequester(page, `/submissions/${id}/respond`, DESK);
  await expect(page.getByRole('textbox', { name: /Your response to the/ })).toHaveValue('');
  const fold = page.locator('details').filter({ hasText: 'Earlier questions (1)' });
  await expect(fold).toBeVisible();
  await expect(fold).not.toHaveAttribute('open', '');
  await fold.locator('summary').click();
  await expect(fold.getByText('Pilot on 4 West.')).toBeVisible();
});
