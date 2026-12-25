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

const titlesOnThePage = (page: Page): Promise<string[]> => page.locator('main li').evaluateAll((li) => li.map((e) => (e.querySelector('p')?.textContent ?? '').trim()));

/** Every title on every page of "On its way" and "Needs you" as the page now stands. */
async function allTitles(page: Page): Promise<string[]> {
  const out: string[] = [];
  for (let at = 0; at < 30; at++) {
    out.push(...(await titlesOnThePage(page)));
    const next = page.getByRole('button', { name: /^Next/ });
    if (!(await next.isVisible().catch(() => false)) || (await next.getAttribute('aria-disabled')) === 'true' || (await next.isDisabled().catch(() => true))) break;
    await next.click();
  }
  return out;
}

test('6a: with 60 newer requests Home says what it shows, and older ones are reached by "Show older requests"', async ({ page }) => {
  await openHome(page);
  await expect(page.getByRole('heading', { level: 2, name: /^(Your requests|On its way)$/ })).toBeVisible({ timeout: 15_000 });
  const more = page.getByRole('button', { name: 'Show older requests' });
  await expect(more).toBeVisible();
  const first = await allTitles(page);
  note(6, 'titles before "Show older requests"', first.length);
  expect(new Set(first).size, 'every request once').toBe(first.length);
  expect(first).not.toContain(OLD_ASKED);
  await openHome(page);
  note(6, 'presses of "Show older requests"', await showAllOlder(page));
  const all = await allTitles(page);
  note(6, 'titles after "Show older requests"', all.length);
  expect(new Set(all).size, 'every request once').toBe(all.length);
  expect(all.length).toBeGreaterThanOrEqual(60 + 2);
  expect(all, 'the oldest request is reached').toContain(OLD_DRAFT);
  expect(all).toContain('Oldest request, with a question asked');
});

test('6b: a request with a question asked, and a draft, that were in an older page are found in "Needs you" with their buttons', async ({ page }) => {
  await openHome(page);
  await showAllOlder(page);
  await expect(page.getByRole('heading', { level: 2, name: 'Needs you' })).toBeVisible();
  await expect(page.getByRole('button', { name: new RegExp(`^Answer 1 question: ${OLD_ASKED}`) })).toBeVisible();
  await expect(page.getByRole('button', { name: new RegExp(`^Continue: ${OLD_DRAFT}`) })).toBeVisible();
  const s = await shapeOf(page);
  note(6, 'shape with everything loaded', s);
  expect(squareOne(s)).toEqual([]);
  // and the red button is the first thing that needs the person, once
  expect(s.red).toHaveLength(1);
});

test('6c: (noted, not enforced) whether Home shows a question asked on an older request before "Show older requests" is pressed', async ({ page }) => {
  await openHome(page);
  await expect(page.getByRole('heading', { level: 2, name: /^(Your requests|On its way)$/ })).toBeVisible({ timeout: 15_000 });
  const needs = await page.getByRole('button', { name: new RegExp(`${OLD_ASKED}`) }).count();
  const red = (await shapeOf(page)).red;
  note(6, 'the asked request is found before "Show older requests"; the red button is', { needs, red });
});
