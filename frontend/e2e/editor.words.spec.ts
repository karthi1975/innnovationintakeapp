// The request type editor, in real Chrome: words that cannot be saved yet are kept for their item and said; publishing and Discard's dialog with only the
// keyboard; and the trial of a rule in which past requests change. Pictures go to EDITOR_PICTURES. Each check has a server with data of its own, which goes with it.
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { freshServer, hooks } from './support/coordinator.ts';
import { REVIEW_API } from './support/domainReview.ts';
import { covered, editor, openEditor, outline, pageScrolls, panel, row, side, SPONSOR, tab } from './support/editor.ts';
import { shapeOf, squareOne } from './support/requester.ts';

hooks('editor-words');
test.beforeEach(freshServer);
const PICTURES = process.env['EDITOR_PICTURES'] ?? fileURLToPath(new URL('./.artifacts/', import.meta.url));
const shot = (page: Page, name: string): Promise<unknown> => page.screenshot({ path: `${PICTURES}${name}.png` });
const heading = (page: Page) => editor(page).getByRole('heading', { level: 2 }).first();
const LONG = 'The business owner of this request';

test('words that cannot be saved: kept for their item, marked in the outline, said beside publishing, gone on discard', async ({ page }) => {
  await openEditor(page, [1440, 780]);
  const short = editor(page).getByRole('textbox', { name: 'Short name' });
  await short.fill(LONG);
  await row(page, /^What outcome do you expect/).click();
  await expect(heading(page)).toHaveText('What outcome do you expect?');
  await editor(page).getByRole('textbox', { name: 'Note under the question' }).fill('One line.');
  await editor(page).getByRole('radio', { name: /^Only when/ }).check();
  await editor(page).getByRole('group', { name: 'Required rule' }).getByRole('button', { name: 'Add a condition' }).click();
  await row(page, /^Business owner/).click();
  await expect(short).toHaveValue(LONG);
  await expect(editor(page).getByText(`Up to 24 characters. This is ${LONG.length}.`)).toBeVisible();
  await expect(row(page, /^Business owner/)).toContainText('Not saved');
  await expect(row(page, /^What outcome do you expect/)).toContainText('Not saved · Changed');
  expect(squareOne(await shapeOf(page))).toEqual([]);
  await shot(page, 'not-saved-1440x780');
  // Back, with the words still in the box
  await short.fill(`${LONG}s`);
  await page.goBack();
  await expect(editor(page).getByText('Not finished: Choose a question.')).toBeVisible();
  await page.goForward();
  await expect(short).toHaveValue(`${LONG}s`);
  await outline(page).getByRole('button', { name: 'Collapse all' }).or(outline(page).getByRole('button', { name: 'Expand all' })).click();
  await outline(page).getByRole('button', { name: 'Collapse all' }).click();
  await expect(row(page, /^About the request/)).toContainText('Selected · 2 not saved');
  // the marks stand under the title, which keeps one line
  expect(await row(page, /^About the request/).locator('span').filter({ hasText: /^About the request \(8\)$/ }).evaluate((e) => e.getClientRects()[0]!.height)).toBeLessThan(30);
  await page.getByRole('button', { name: 'Publish…' }).click();
  await expect(page.getByText('2 items have words that are not saved and will not be published.')).toBeVisible();
  await shot(page, 'not-saved-publish-1440x780');
  await page.getByRole('button', { name: 'Discard draft…' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: /^Discard 1 change/ }).click();
  await expect(page.getByText('The draft of IT request was discarded.')).toBeVisible();
  await expect(outline(page).getByText(/not saved/i)).toHaveCount(0);
});

test('with only the keyboard: search, open a result, edit, "Go to it", publish, and Discard opened and cancelled', async ({ page }) => {
  await openEditor(page, [1366, 650], SPONSOR);
  const under: string[] = [];
  const press = async (key: string): Promise<void> => {
    await page.keyboard.press(key);
    const c = await covered(page);
    if (c) under.push(c);
  };
  /** The name of what has the keyboard: its label, or its words. */
  const now = (): Promise<string> =>
    page.evaluate(() => {
      const e = document.activeElement as HTMLInputElement | null;
      return (e?.getAttribute('aria-label') ?? e?.labels?.[0]?.textContent ?? e?.textContent ?? '').trim();
    });
  const tabTo = async (name: RegExp, key = 'Tab'): Promise<void> => {
    for (let i = 0; i < 260; i++) {
      await press(key);
      if (name.test(await now())) return;
    }
    throw new Error(`Tab never reached ${name}`);
  };
  await tabTo(/^Search the definition/);
  await page.keyboard.type('outcome');
  await expect(outline(page).getByRole('status')).toHaveText(/^\d+ results?$/);
  await tabTo(/^What outcome do you expect/);
  await press('Enter');
  await expect(heading(page)).toHaveText('What outcome do you expect?');
  await tabTo(/^Note under the question/);
  await page.keyboard.type('One line.');
  await press('Tab');
  await expect(page.getByText(/^Saved /)).toBeVisible();
  await tabTo(/^Preview$/);
  await press('ArrowRight');
  await expect(tab(page, /^Checks/)).toHaveAttribute('aria-selected', 'true');
  await tabTo(/^Go to it/);
  await press('Enter');
  await expect(heading(page)).toBeFocused();
  await expect(heading(page)).not.toHaveText('What outcome do you expect?');
  // Discard, opened and cancelled: the keyboard is in the dialog, then back on the button
  await tabTo(/^Discard draft…$/, 'Shift+Tab');
  await press('Enter');
  const dialog = page.getByRole('alertdialog');
  await expect(dialog.getByRole('button', { name: 'Discard 1 change' })).toBeVisible();
  expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  for (let i = 0; i < 5 && (await now()) !== 'Keep editing'; i++) await press('Tab');
  await press('Enter');
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Discard draft…' })).toBeFocused();
  // Publish
  await tabTo(/^Publish…$/);
  await press('Enter');
  await expect(page.getByRole('heading', { name: 'Publish IT request version 2' })).toBeFocused();
  await tabTo(/^I have read the warnings/);
  await press('Space');
  await tabTo(/^Notes about this version/);
  await page.keyboard.type('A note under one question.');
  await tabTo(/^Publish IT request version 2$/);
  await press('Enter');
  const done = page.getByRole('status').filter({ hasText: /^Published IT request version 2/ });
  await expect(done).toBeVisible();
  await expect(done).toBeFocused();
  expect([...new Set(under)]).toEqual([]);
  expect(await pageScrolls(page)).toBe(false);
  await shot(page, 'published-1366x650');
});

test('a rule changed so that past requests change: their titles fit the right pane', async ({ page }) => {
  await openEditor(page, [1440, 780], '?area=routingRule&item=architecture');
  await expect(side(page).getByText('None of the 15 past requests would change.').first()).toBeVisible({ timeout: 15_000 });
  await editor(page).getByRole('checkbox', { name: 'No', exact: true }).check();
  await expect(side(page).getByText('9 of 15 past requests would change').first()).toBeVisible({ timeout: 15_000 });
  await expect(side(page).getByText('Architecture would review 15, not 6.')).toBeVisible();
  expect(await panel(page).evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  expect(await panel(page).locator('summary').evaluateAll((all) => all.filter((s) => s.scrollWidth > s.clientWidth).length)).toBe(0);
  expect(squareOne(await shapeOf(page))).toEqual([]);
  await shot(page, 'trial-1440x780');
  await panel(page).locator('summary').filter({ hasText: 'Equipment loan booking page' }).first().click();
  await expect(panel(page).getByText(/^Does this request require a new solution/).filter({ visible: true })).toHaveCount(1);
  await shot(page, 'trial-open-1440x780');
});

test('typing while a publish is on its way: the words and the keyboard stay, and they save on the new draft', async ({ page }) => {
  await openEditor(page, [1440, 780]);
  await editor(page).getByRole('textbox', { name: 'Short name' }).fill('Owner');
  await editor(page).getByRole('textbox', { name: 'Short name' }).blur();
  await expect(page.getByText(/^Saved /)).toBeVisible();
  let release = (): void => undefined;
  const gate = new Promise<void>((done) => (release = done));
  await page.route('**/draft/publish', async (route) => {
    const answer = await route.fetch({ url: `${REVIEW_API}${new URL(route.request().url()).pathname}` }); // the server has published; its answer waits
    await gate;
    await route.fulfill({ response: answer });
  });
  await page.getByRole('button', { name: 'Publish…' }).click();
  await page.getByRole('checkbox', { name: /^I have read the warnings/ }).check();
  await page.getByRole('button', { name: 'Publish IT request version 2' }).click();
  await row(page, /^What outcome do you expect/).click();
  await expect(heading(page)).toHaveText('What outcome do you expect?');
  const note = editor(page).getByRole('textbox', { name: 'Note under the question' });
  await note.click();
  await page.keyboard.type('One ');
  release();
  await expect(page.getByText(/^Published IT request version 2/)).toBeVisible();
  await expect(note).toBeFocused();
  await page.keyboard.type('line.');
  await expect(note).toHaveValue('One line.');
  await page.keyboard.press('Tab');
  await expect(page.getByText('Draft from version 2 · 1 change')).toBeVisible();
  await expect(row(page, /^What outcome do you expect/)).toContainText('Changed');
  await page.reload();
  await expect(note).toHaveValue('One line.');
});

test('leaving with an item marked "Not saved" asks first', async ({ page }) => {
  await openEditor(page, [1440, 780]);
  const short = editor(page).getByRole('textbox', { name: 'Short name' });
  await short.fill(LONG);
  await page.getByRole('link', { name: 'Request types' }).click();
  await expect(page.getByRole('alertdialog')).toContainText('Your text is not saved.');
  await page.getByRole('alertdialog').getByRole('button', { name: 'Stay' }).click();
  await expect(short).toHaveValue(LONG);
  await page.getByRole('link', { name: 'Request types' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Leave' }).click();
  await expect(page).toHaveURL(/\/admin$/);
});
