// ARCH-all-screens S30 (d): an answer changed in place on the check page ("Where it goes": press the answer, choose, Done or Undo). At every step the number
// the page says in three places (the sentence "needs review by N IT domains", the rows listed once Done, the red button "Send to N IT domains") is the
// same, and after Send it is the number of domains the server records. Also by the keyboard: the cursor goes in, and comes back to the answer.
// Helpers: support/form.ts, support/requester.ts.
import { expect, test, type Page } from '@playwright/test';
import { ws } from './support/coordinator.ts';
import { asRequester, DESK, freshServer, hooks, make, note } from './support/requester.ts';
import { focused, routedDraft } from './support/form.ts';

hooks('form-inplace');
test.beforeAll(freshServer);

const sendButton = (page: Page) => page.getByRole('button', { name: /^Send to / });
const change = (page: Page, label: RegExp) => page.getByRole('button', { name: label });
const rows = (page: Page) => page.getByRole('list', { name: 'IT domains it goes to' }).getByRole('listitem');

/** The number said by the button, by the sentence, and (when nothing is open) by the rows. */
async function counts(page: Page): Promise<{ button: number; sentence: number; rows: number }> {
  const label = (await sendButton(page).innerText()).trim();
  const button = /(\d+) IT domains?$/.exec(label)?.[1];
  const said = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
  const sentence = /needs review by (\d+) IT domains?/.exec(said)?.[1];
  return { button: button ? Number(button) : 0, sentence: sentence ? Number(sentence) : /no additional IT domain review/.test(said) ? 0 : -1, rows: await rows(page).count() };
}

async function open(page: Page, title: string): Promise<string> {
  const id = await make(title, true);
  await asRequester(page, `/submissions/${id}/review`, DESK);
  await routedDraft(page, id);
  return id;
}

test('a change in place: every step says the same number three times; Undo brings it back; after Send the server has the same number', async ({ page }) => {
  const id = await open(page, 'Changed in place');
  const start = await counts(page);
  note('inplace', 'start', start);
  expect(start).toEqual({ button: 4, sentence: 4, rows: 4 });
  const steps: string[] = [];

  // 1. AI: Yes -> No. The page says what leaves, with Undo.
  await change(page, /^Artificial intelligence: Yes\. Change it$/).click();
  await page.getByRole('radiogroup', { name: /artificial intelligence/ }).getByRole('radio', { name: 'No' }).check();
  await expect(page.getByText(/No longer/).first()).toBeVisible();
  const words = (await page.locator('main').innerText()).replace(/\s+/g, ' ').match(/No longer[^.]*\./)?.[0] ?? '';
  steps.push(words);
  const afterNo = await counts(page);
  expect(afterNo.button).toBe(afterNo.sentence);
  expect(afterNo.button).toBeLessThan(4);
  await page.getByRole('button', { name: 'Done' }).click();
  expect(await counts(page)).toEqual({ button: afterNo.button, sentence: afterNo.button, rows: afterNo.button });

  // 2. Undo brings the 4 back
  await page.getByRole('button', { name: 'Undo' }).click();
  expect(await counts(page)).toEqual({ button: 4, sentence: 4, rows: 4 });
  await expect(page.getByText('Artificial intelligence: Yes').first()).toBeVisible();

  // 3. Data: Yes -> No, and AI too; kept
  await change(page, /^Nonpublic data: Yes\. Change it$/).click();
  await page.getByRole('radiogroup', { name: /nonpublic data/ }).getByRole('radio', { name: 'No' }).check();
  await page.getByRole('button', { name: 'Done' }).click();
  const noData = await counts(page);
  expect(noData.button).toBe(noData.sentence);
  expect(noData.rows).toBe(noData.button);
  steps.push(`no data: ${noData.button}`);
  await change(page, /^Artificial intelligence: Yes\. Change it$/).click();
  await page.getByRole('radiogroup', { name: /artificial intelligence/ }).getByRole('radio', { name: 'No' }).check();
  await page.getByRole('button', { name: 'Done' }).click();
  const last = await counts(page);
  expect(last.button).toBe(last.sentence);
  expect(last.rows).toBe(last.button);
  expect(last.button).toBeLessThan(noData.button);
  steps.push(`no AI either: ${last.button}`);
  note('inplace', 'steps', steps);

  // Send: the number on the button is what the server records
  const label = (await sendButton(page).innerText()).trim();
  await sendButton(page).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Your request was sent' })).toBeVisible({ timeout: 15_000 });
  const w = await ws(id);
  note('inplace', 'server routed', w.routing.routedDomains);
  expect(w.routing.routedDomains.length, `button said "${label}"`).toBe(last.button);
});

test('a change in place that is undone and then Send: the first answers are what the server records', async ({ page }) => {
  const id = await open(page, 'Changed and undone');
  await change(page, /^Artificial intelligence: Yes\. Change it$/).click();
  await page.getByRole('radiogroup', { name: /artificial intelligence/ }).getByRole('radio', { name: 'No' }).check();
  await page.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: 'Undo' }).click();
  const c = await counts(page);
  expect(c).toEqual({ button: 4, sentence: 4, rows: 4 });
  await sendButton(page).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Your request was sent' })).toBeVisible({ timeout: 15_000 });
  expect((await ws(id)).routing.routedDomains.length).toBe(4);
});

test('a change in place that is left open when Send is pressed: the number on the button is still what the server records', async ({ page }) => {
  const id = await open(page, 'Changed and left open');
  await change(page, /^Nonpublic data: Yes\. Change it$/).click();
  await page.getByRole('radiogroup', { name: /nonpublic data/ }).getByRole('radio', { name: 'No' }).check();
  const c = await counts(page);
  expect(c.button).toBe(c.sentence);
  await sendButton(page).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Your request was sent' })).toBeVisible({ timeout: 15_000 });
  expect((await ws(id)).routing.routedDomains.length).toBe(c.button);
});

test('by the keyboard: Enter opens the answer, an arrow key chooses, Done closes it and the cursor is not lost', async ({ page }) => {
  await open(page, 'Changed by keys');
  const answer = change(page, /^Artificial intelligence: Yes\. Change it$/);
  await answer.focus();
  await page.keyboard.press('Enter');
  await expect(answer).toHaveAttribute('aria-expanded', 'true');
  // the cursor goes on into the open question: Tab reaches its choices
  // (the question's own "Why we ask" icon button comes first, as it does on every question)
  let inside = await focused(page);
  for (let i = 0; i < 3 && inside.role !== 'radio'; i += 1) {
    await page.keyboard.press('Tab');
    inside = await focused(page);
  }
  note('inplace', 'cursor in the open question', inside);
  expect(inside.role).toBe('radio');
  // the choice is moved by the arrow keys: Yes, No, Unsure; from Yes one step is No
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radiogroup', { name: /artificial intelligence/ }).getByRole('radio', { name: 'No' })).toBeChecked();
  const c = await counts(page);
  expect(c.button).toBe(c.sentence);
  // Done by the keyboard
  for (let i = 0; i < 8; i += 1) {
    await page.keyboard.press('Tab');
    if ((await focused(page)).text === 'Done') break;
  }
  expect((await focused(page)).text).toBe('Done');
  await page.keyboard.press('Enter');
  const back = await focused(page);
  note('inplace', 'cursor after Done', back);
  // the line the answer stood in has gone (AI no longer decides anything), so the cursor stands on the place it was: the heading of "Where it goes"
  expect(back.tag).not.toBe('body');
  expect(back.text).toBe('Where it goes');
});

test('by the keyboard: an answer that stays (Unsure, the same places) is closed with Done and the cursor is back on that answer', async ({ page }) => {
  await open(page, 'Kept by keys');
  const answer = change(page, /^Nonpublic data: Yes\. Change it$/);
  await answer.focus();
  await page.keyboard.press('Enter');
  for (let i = 0; i < 3 && (await focused(page)).role !== 'radio'; i += 1) await page.keyboard.press('Tab');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radiogroup', { name: /nonpublic data/ }).getByRole('radio', { name: 'Unsure' })).toBeChecked();
  await page.getByRole('button', { name: 'Done' }).focus();
  await page.keyboard.press('Enter');
  const back = await focused(page);
  note('inplace', 'cursor after Done on an answer that stays', back);
  expect(back.name).toMatch(/Nonpublic data: Unsure\. Change it/);
});
