// The request type editor in use, in real Chrome: sections, search, links, Back and Forward, "Go to it", each pane at its own place, no edit lost, a condition
// left unfinished, and the whole flow with only the keyboard.
import { expect, test, type Page } from '@playwright/test';
import { freshServer, hooks } from './support/coordinator.ts';
import { covered, editor, list, openEditor, outline, panel, row, scrollTopOf, side, SPONSOR, tab } from './support/editor.ts';

hooks('editor-flow');
test.beforeEach(freshServer);
const LAPTOP = [1440, 780] as const;
const heading = (page: Page) => editor(page).getByRole('heading', { level: 2 }).first();
const chosen = (page: Page) => list(page).locator('[aria-current="true"]');
/** The router draws a new tab or item a moment later: wait for it before the next step. */
const show = async (page: Page, name: RegExp): Promise<void> => {
  await tab(page, name).click();
  await expect(tab(page, name)).toHaveAttribute('aria-selected', 'true');
};
const inPane = (page: Page, name: RegExp) =>
  row(page, name).evaluate((e) => {
    const pane = e.closest('[aria-label="List of areas"]')!.getBoundingClientRect();
    const r = e.getBoundingClientRect();
    return r.top >= pane.top && r.bottom <= pane.bottom + 1;
  });

test('sections: one open at first, the whole row opens it, its heading stays while its questions scroll, all at once, and remembered', async ({ page }) => {
  await openEditor(page, LAPTOP);
  await expect(outline(page).getByRole('button', { expanded: true })).toHaveCount(2); // Questions, and the section of the open question
  const services = row(page, /^What the work involves: services/);
  const box = (await services.boundingBox())!;
  await page.mouse.click(box.x + box.width - 6, box.y + 4); // the far end of the row, not the arrow
  await expect(services).toHaveAttribute('aria-expanded', 'true');
  await expect(row(page, /^About the request/)).toHaveAttribute('aria-expanded', 'true');
  await outline(page).getByRole('button', { name: 'Expand all' }).click();
  await expect(outline(page).getByRole('button', { expanded: false })).toHaveCount(0);
  // the heading of the section in view stays at the top of the pane
  await list(page).evaluate((e) => (e.scrollTop = 200));
  const gap = await row(page, /^About the request/).evaluate((e) => e.getBoundingClientRect().top - e.closest('[aria-label="List of areas"]')!.getBoundingClientRect().top);
  expect(Math.abs(gap)).toBeLessThan(2);
  await outline(page).getByRole('button', { name: 'Collapse all' }).click();
  await expect(row(page, /^About the request.*Selected$/)).toBeVisible();
  await services.click();
  await page.reload();
  await expect(services).toHaveAttribute('aria-expanded', 'true');
  await expect(row(page, /^Pages/)).toHaveAttribute('aria-expanded', 'false');
});

test('search: opens the sections with a match, counts, says when there is none, and puts the outline back', async ({ page }) => {
  await openEditor(page, LAPTOP);
  const search = outline(page).getByRole('searchbox');
  await search.fill('patient');
  await expect(outline(page).getByRole('status')).toHaveText(/^\d+ results$/);
  const n = Number((await outline(page).getByRole('status').innerText()).split(' ')[0]);
  await expect(list(page).getByRole('listitem')).toHaveCount(n);
  await expect(row(page, /^About the request/)).toHaveCount(0);
  await search.fill('zzz');
  await expect(outline(page).getByRole('status')).toHaveText('Nothing matches “zzz”.');
  await search.fill('');
  await expect(row(page, /^About the request/)).toHaveAttribute('aria-expanded', 'true');
  await expect(row(page, /^Pages/)).toHaveAttribute('aria-expanded', 'false');
});

test('a link opens the section and brings the item into view; Back and Forward do the same', async ({ page }) => {
  await openEditor(page, [1366, 650], '?area=doorRequirement&item=legal.questions&tab=changes');
  await expect(chosen(page)).toHaveText(/^Legal questions/);
  expect(await inPane(page, /^Legal questions/)).toBe(true);
  await expect(tab(page, /^Changes/)).toHaveAttribute('aria-selected', 'true');
  await list(page).evaluate((e) => (e.scrollTop = 0));
  await outline(page).getByRole('button', { name: /^Questions/ }).click();
  await row(page, /^About the request/).click();
  await row(page, /^What outcome do you expect/).click();
  await row(page, /^IT domains/).click();
  await page.goBack();
  await expect(heading(page)).toHaveText('Legal questions');
  await expect.poll(() => inPane(page, /^Legal questions/)).toBe(true);
  await page.goForward();
  await expect(heading(page)).toHaveText('What outcome do you expect?');
  await expect.poll(() => inPane(page, /^What outcome do you expect/)).toBe(true);
});

test('"Go to it" works through the warnings: the item, its section, the keyboard on its heading, and the list where it was', async ({ page }) => {
  await openEditor(page, LAPTOP);
  for (const n of [5, 6]) {
    const go = panel(page).getByRole('button', { name: /^Go to it/ }).nth(n);
    await go.scrollIntoViewIfNeeded();
    const before = await scrollTopOf(panel(page));
    expect(before).toBeGreaterThan(0);
    await go.click();
    await expect(heading(page)).toBeFocused();
    await expect.poll(() => chosen(page).evaluate((e) => e.getBoundingClientRect().height)).toBeGreaterThan(0);
    await expect(chosen(page)).toBeInViewport();
    expect(await scrollTopOf(panel(page))).toBe(before);
    await expect(tab(page, /^Checks/)).toHaveAttribute('aria-selected', 'true');
  }
});

test('each pane keeps its own place, the title stays, another item starts at the top, and a long text is whole', async ({ page }) => {
  await openEditor(page, LAPTOP);
  await panel(page).evaluate((e) => (e.scrollTop = 400));
  await show(page, /^Preview/);
  await panel(page).evaluate((e) => (e.scrollTop = 120));
  await show(page, /^Checks/);
  await expect.poll(() => scrollTopOf(panel(page))).toBe(400);
  await show(page, /^Preview/);
  await expect.poll(() => scrollTopOf(panel(page))).toBe(120);
  const help = editor(page).getByRole('textbox', { name: 'Why we ask, and an example' });
  expect(await help.evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(0);
  await editor(page).evaluate((e) => (e.scrollTop = 500));
  const top = await heading(page).evaluate((e) => e.getBoundingClientRect().top - e.closest('[aria-label="Editor"]')!.getBoundingClientRect().top);
  expect(top).toBeGreaterThanOrEqual(0);
  expect(top).toBeLessThan(24);
  await list(page).evaluate((e) => (e.scrollTop = 60));
  await row(page, /^Who will use or benefit/).click();
  await expect(heading(page)).toHaveText(/^Who will use or benefit/);
  expect(await scrollTopOf(editor(page))).toBe(0);
  expect(await scrollTopOf(list(page))).toBe(60);
  // scrolling past the end of a pane never moves the page
  await editor(page).hover();
  await page.mouse.wheel(0, 9000);
  await page.mouse.wheel(0, 9000);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('no edit is lost: another question, a closed section, another tab, and Back in the middle of a word', async ({ page }) => {
  await openEditor(page, LAPTOP);
  await editor(page).getByRole('textbox', { name: 'Short name' }).fill('Owner');
  await row(page, /^What outcome do you expect/).click();
  await expect(heading(page)).toHaveText('What outcome do you expect?');
  await expect(page.getByText(/^Saved /)).toBeVisible();
  await editor(page).getByRole('textbox', { name: 'Note under the question' }).fill('One line.');
  await page.goBack(); // still in the box
  await expect(heading(page)).toHaveText('Business owner');
  await expect(editor(page).getByRole('textbox', { name: 'Short name' })).toHaveValue('Owner');
  await page.goForward();
  await expect(heading(page)).toHaveText('What outcome do you expect?');
  await expect(editor(page).getByRole('textbox', { name: 'Note under the question' })).toHaveValue('One line.');
  await editor(page).getByRole('textbox', { name: 'Note under the question' }).fill('Two lines.');
  await row(page, /^About the request/).click();
  await tab(page, /^Changes/).click();
  await expect(tab(page, /^Changes/)).toContainText('2');
  await page.reload();
  await expect(editor(page).getByRole('textbox', { name: 'Note under the question' })).toHaveValue('Two lines.');
});

test('the whole flow with only the keyboard, and nothing that stays covers the focused control', async ({ page }) => {
  await openEditor(page, [1366, 650], SPONSOR);
  const under: string[] = [];
  const press = async (key: string): Promise<void> => {
    await page.keyboard.press(key);
    const c = await covered(page);
    if (c) under.push(c);
  };
  const tabTo = async (name: RegExp, key = 'Tab', max = 260): Promise<void> => {
    for (let i = 0; i < max; i++) {
      await press(key);
      const now = await page.evaluate(() => (document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent ?? '').trim());
      if (name.test(now)) return;
    }
    throw new Error(`Tab never reached ${name}`);
  };
  await tabTo(/^List of areas$/); // the pane itself can be scrolled with the arrow keys
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => scrollTopOf(list(page))).toBeGreaterThan(0);
  // the browser slides the pane for a tenth of a second: what is covered is asked once it stands still
  let was = -1;
  await expect
    .poll(async () => {
      const before = was;
      was = await scrollTopOf(list(page));
      return was === before;
    }, { intervals: [60] })
    .toBe(true);
  await tabTo(/^What the work involves: design/);
  await press('Enter');
  await tabTo(/^Will /);
  await press('Enter');
  await expect(heading(page)).toHaveText(/^Will /);
  await tabTo(/^Editor$/);
  // through every control of the form, and back up through the outline
  await tabTo(/^Preview$/);
  await press('ArrowRight');
  await expect(tab(page, /^Checks/)).toHaveAttribute('aria-selected', 'true');
  await tabTo(/^Go to it/);
  await press('Enter');
  await expect(heading(page)).toBeFocused();
  await tabTo(/^What the work involves: services/, 'Shift+Tab');
  await tabTo(/^Expand all$/, 'Shift+Tab');
  await press('Enter');
  await tabTo(/^Editor$/);
  await tabTo(/^About the request/, 'Shift+Tab');
  expect([...new Set(under)]).toEqual([]);
});

test('a condition begun and closed unfinished is gone from the screen, and its words are there when it opens again', async ({ page }) => {
  await openEditor(page, LAPTOP, '?area=routingRule&item=security');
  await expect(side(page).getByText('Tried on the rules alone.')).toBeVisible({ timeout: 15_000 });
  const pane = editor(page);
  await pane.getByRole('button', { name: 'Add another condition' }).click();
  const fresh = pane.getByRole('group', { name: 'New condition' });
  await fresh.getByRole('button', { name: 'Add a condition' }).click();
  await fresh.getByRole('combobox', { name: 'Question' }).selectOption({ label: 'How much total IT work do you expect this request to require?' });
  await fresh.getByRole('combobox', { name: 'How to compare' }).selectOption({ label: 'has been answered' });
  const third = pane.getByRole('button', { name: /^“How much total IT work/ });
  await expect(third).toHaveAttribute('aria-expanded', 'true');
  // a second row begun in it, and closed
  const rows = pane.getByRole('group', { name: 'Condition 3' });
  await rows.getByRole('button', { name: 'Add a condition' }).click();
  await rows.getByRole('combobox', { name: 'Question' }).last().selectOption({ label: 'Does this request involve an application?' });
  await third.click();
  await expect(third).toHaveText(/\(not finished\)$/);
  const shown = (): Promise<string> => third.evaluate((b) => getComputedStyle(b.nextElementSibling!).display);
  expect(await shown()).toBe('none');
  await third.click();
  expect(await shown()).toBe('flex');
  await expect(rows.getByRole('combobox', { name: 'Question' }).last().locator('option:checked')).toHaveText('Does this request involve an application?');
});
