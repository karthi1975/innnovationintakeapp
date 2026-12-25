// ARCH-all-screens S24, acceptance 6: a requester with 60 more requests. Older ones are reachable ("Show older requests", then the pages of ten), a
// draft or a request with a question asked that is in an older page is found, every request is on Home once, and the page keeps its shape.
import { expect, test, type Page } from '@playwright/test';
import { ask, bulk, freshServer, hooks, make, note, openHome, shapeOf, squareOne } from './support/requester.ts';

hooks('home-many');
const OLD_ASKED = 'Oldest request, with a question asked';
const OLD_DRAFT = 'Oldest draft, not yet sent';
test.beforeAll(async () => {
  await freshServer();
  const asked = await make(OLD_ASKED);
  await ask(asked);
  await make(OLD_DRAFT, true);
  await bulk(60);
});

/** Presses "Show older requests" until there is no more (each press reads one more page of 50). Answers how many presses it took. */
async function showAllOlder(page: Page): Promise<number> {
  let presses = 0;
  await expect(page.getByRole('heading', { level: 2, name: /^(Your requests|On its way)$/ })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('button', { name: 'Show older requests' })).toBeVisible({ timeout: 15_000 });
  for (; presses < 10; ) {
    const more = page.getByRole('button', { name: 'Show older requests' });
    if ((await more.count()) === 0) break;
    await more.click();
    presses += 1;
    // the page read answered 200 at once: the button must stop being busy (it is busy while the page is read)
    await expect(page.getByRole('button', { name: 'Show older requests' }).or(page.getByRole('heading', { level: 2, name: 'On its way' })).first()).toBeVisible();
    await expect.poll(async () => (await more.count()) === 0 || (await more.getAttribute('aria-disabled')) !== 'true', { timeout: 8000, message: 'the button "Show older requests" is still busy 8 s after the older page was read' }).toBe(true);
  }
  await expect(page.getByRole('button', { name: 'Show older requests' })).toHaveCount(0);
  return presses;
}

/** The titles of one list: "Needs you" is read once, and "On its way" on every page of its pager (the two lists never count each other's rows). */
const titlesIn = (page: Page, heading: string): Promise<string[]> =>
  page.locator(`section[aria-labelledby="${heading}"] li`).evaluateAll((li) => li.map((e) => (e.querySelector('p')?.textContent ?? '').trim()));
const needsYou = (page: Page): Promise<string[]> => titlesIn(page, 'waiting-heading');

/** Every title in "On its way" on every page of its pager. */
async function onItsWay(page: Page): Promise<string[]> {
  const out: string[] = [];
  for (let at = 0; at < 30; at++) {
    out.push(...(await titlesIn(page, 'your-requests-heading')));
    const next = page.getByRole('button', { name: /^Next/ });
    if (!(await next.isVisible().catch(() => false)) || (await next.getAttribute('aria-disabled')) === 'true' || (await next.isDisabled().catch(() => true))) break;
    await next.click();
  }
  return out;
}

test('6a: with 60 newer requests every request is on Home once over both lists, and older ones are reached by "Show older requests"', async ({ page }) => {
  await openHome(page);
  await expect(page.getByRole('heading', { level: 2, name: /^(Your requests|On its way)$/ })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('button', { name: 'Show older requests' })).toBeVisible();
  const needs1 = await needsYou(page);
  const way1 = await onItsWay(page);
  note(6, 'before "Show older requests": Needs you / On its way', [needs1.length, way1.length]);
  expect(new Set([...needs1, ...way1]).size, 'every request once over both lists').toBe(needs1.length + way1.length);
  await openHome(page);
  note(6, 'presses of "Show older requests"', await showAllOlder(page));
  const needs2 = await needsYou(page);
  const way2 = await onItsWay(page);
  const all = [...needs2, ...way2];
  note(6, 'after: Needs you / On its way / all', [needs2.length, way2.length, all.length]);
  expect(new Set(all).size, 'every request once over both lists').toBe(all.length);
  expect(all.length, '60 made, 2 older, and the sample requests').toBeGreaterThanOrEqual(62);
  expect(all).toContain(OLD_ASKED);
  expect(all).toContain(OLD_DRAFT);
  expect(way2.some((t) => /^Sample request 003 /.test(t)), 'the oldest of the 60 is reached').toBe(true);
});

test('6b: a request with a question asked and a draft, both older than 50 newer ones, are in "Needs you" with their buttons', async ({ page }) => {
  await openHome(page);
  await expect(page.getByRole('heading', { level: 2, name: 'Needs you' })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('button', { name: new RegExp(`^Answer 1 question: ${OLD_ASKED}`) })).toBeVisible();
  await expect(page.getByRole('button', { name: new RegExp(`^Continue: ${OLD_DRAFT}`) })).toBeVisible();
  await showAllOlder(page);
  expect(await needsYou(page), 'after "Show older requests" each is still there once').toEqual(expect.arrayContaining([OLD_ASKED, OLD_DRAFT]));
  const titles = await needsYou(page);
  expect(titles.filter((t) => t === OLD_ASKED)).toHaveLength(1);
  const s = await shapeOf(page);
  note(6, 'shape with everything loaded', s);
  expect(squareOne(s)).toEqual([]);
  expect(s.red).toHaveLength(1);
});

test('6c: a question asked on the oldest of 60 requests is first in "Needs you" and is the one red button, with nothing pressed', async ({ page }) => {
  await openHome(page);
  await expect(page.getByRole('heading', { level: 2, name: 'Needs you' })).toBeVisible({ timeout: 15_000 });
  const needs = await needsYou(page);
  note(6, 'Needs you before anything is pressed', needs);
  expect(needs[0], 'the question asked comes first').toBe(OLD_ASKED);
  const red = (await shapeOf(page)).red;
  expect(red).toEqual(['Answer 1 question']);
  await expect(page.getByRole('button', { name: /^Start an? / })).toBeVisible();
  const start = await page.getByRole('button', { name: /^Start an? / }).first().evaluate((e) => getComputedStyle(e).backgroundColor);
  expect(start, 'starting a request is quiet when something needs the person').not.toMatch(/rgb\((1[5-9]\d|2\d\d), [0-6]?\d, [0-6]?\d\)/);
});
