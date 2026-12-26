// ARCH-all-screens S24, acceptance 2, 3 and 7 for the request page: no axe failure, no sideways scroll, one red button at most, nothing cut off, at 320, 390,
// 768, 1024 and 1440, in every state (draft, sent, 1, 6 and 9 IT domains, long title, long governance body, asked, decided, reopened); keyboard only; the
// picture at 1440 for the comparison with the mock-up. Helpers: support/requester.ts.
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { api } from './support/queues.ts';
import { DESK, FIVE, LONG_BODY, LONG_TITLE, freshServer, hooks, lanesOf, longBody, note, openRequest, requestLine, scenarios, shapeOf, squareOne, todayShort } from './support/requester.ts';

hooks('request-look');
let ids: Record<string, string> = {};
test.beforeAll(async () => {
  await freshServer();
  ids = await scenarios();
});

const STATES = ['draft', 'zero', 'one', 'six', 'nine', 'long', 'asked', 'decided', 'reopened'] as const;
const LINES: Record<(typeof STATES)[number], RegExp> = {
  draft: /^Draft\. /,
  zero: /^With the intake coordinator, today\./,
  one: /^With 1 IT domain, not signed off yet\./,
  six: /^With 6 IT domains, 3 signed off\./,
  nine: /^With 9 IT domains, 4 signed off\./,
  long: new RegExp(`^With governance \\(${LONG_BODY}\\), today\\.`),
  asked: /^Bea Lin asked you 1 question, today\./,
  decided: new RegExp(`^Approved by ${LONG_BODY} on ${todayShort()}\\.`),
  reopened: /^Reopened\. It is with the intake coordinator again\./,
};

for (const size of FIVE) {
  test(`2: request page at ${size[0]}: every state has no axe failure, no sideways scroll, one red button at most, nothing cut off`, async ({ page }) => {
    await longBody(page);
    const found: string[] = [];
    for (const state of STATES) {
      await openRequest(page, ids[state]!, size);
      const line = await requestLine(page);
      const s = await shapeOf(page);
      note(`2-${size[0]}`, state, { line, ...s });
      expect(line, `the line in the "${state}" state`).toMatch(LINES[state]);
      found.push(...squareOne(s).map((x) => `${state}: ${x}`));
      // the long title is the heading, whole
      if (state === 'long') await expect(page.getByRole('heading', { level: 1 }).first()).toContainText(LONG_TITLE);
    }
    expect(found, `the request page at ${size[0]}`).toEqual([]);
  });
}

test('3: red: only "Answer N questions", and only when something was asked', async ({ page }) => {
  const red: Record<string, string[]> = {};
  for (const state of STATES) {
    await openRequest(page, ids[state]!, DESK);
    red[state] = (await shapeOf(page)).red;
  }
  note(3, 'red buttons by state, request page', red);
  expect(red['asked']).toEqual(['Answer 1 question']);
  for (const state of STATES.filter((x) => x !== 'asked')) expect(red[state], `no red button when "${state}"`).toEqual([]);
});

test('3: keyboard only: open a domain, read the box, close it, focus returns to the name', async ({ page }) => {
  for (const size of [DESK, FIVE[1]]) {
    await openRequest(page, ids['nine']!, size);
    const name = page.getByRole('button', { name: /^Security: why/ });
    await expect(name).toBeVisible();
    let reached = false;
    for (let i = 0; i < 80 && !reached; i++) {
      await page.keyboard.press('Tab');
      reached = await name.evaluate((e) => e === document.activeElement);
    }
    expect(reached, `Tab reaches the name Security at ${size[0]}`).toBe(true);
    await page.keyboard.press('Enter');
    const box = page.getByRole('dialog', { name: 'Security' });
    await expect(box).toBeVisible();
    const read = (await box.innerText()).replace(/\s+/g, ' ');
    note(3, `the box of Security at ${size[0]}`, read);
    expect(read).toMatch(/Signed off/);
    expect(read).toContain('says it is fine, in words a requester can read.');
    // focus is inside the box (Tab stays in it)
    await page.keyboard.press('Tab');
    expect(await box.evaluate((e) => e.contains(document.activeElement)), 'focus stays inside the open box').toBe(true);
    await page.keyboard.press('Escape');
    await expect(box).toHaveCount(0);
    await expect.poll(() => name.evaluate((e) => e === document.activeElement), { message: 'focus returns to the name' }).toBe(true);
    // and by the Close button
    await page.keyboard.press('Enter');
    await expect(box).toBeVisible();
    await box.getByRole('button', { name: 'Close' }).focus();
    await page.keyboard.press('Enter');
    await expect(box).toHaveCount(0);
    await expect.poll(() => name.evaluate((e) => e === document.activeElement), { message: 'focus returns to the name after Close' }).toBe(true);
  }
});

test('3: keyboard only: a request with a question asked is answered from its page without a mouse', async ({ page }) => {
  await openRequest(page, ids['asked']!, DESK);
  const answer = page.getByRole('button', { name: /^Answer/ }).first();
  let reached = false;
  for (let i = 0; i < 80 && !reached; i++) {
    await page.keyboard.press('Tab');
    reached = await answer.evaluate((e) => e === document.activeElement);
  }
  expect(reached).toBe(true);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/respond$/);
});

test('7: the request page at 1440 as Sam Ortiz (the Medication robot), for the comparison with the mock-up', async ({ page }) => {
  const list = await api<{ items: { id: string; reference: string }[] }>('/api/submissions?limit=50', 'sam-ortiz');
  const robot = list.items.find((i) => i.reference === 'ITR-2026-0001')!;
  await openRequest(page, robot.id, DESK, 'sam-ortiz');
  await page.waitForTimeout(800);
  const dir = fileURLToPath(new URL('.artifacts/', import.meta.url));
  await page.screenshot({ path: `${dir}real-req.png` });
  note(7, 'line', await requestLine(page));
  note(7, 'lanes', (await lanesOf(page)).rows);
});
