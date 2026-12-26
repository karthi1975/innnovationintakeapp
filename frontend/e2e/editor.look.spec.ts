// The request type editor as a workspace of three panes, in real Chrome: it fills the window and the page does not scroll, every pane can be scrolled to its
// last thing, two panes from 900, one column under that. No axe failure, nothing cut off, one red button. Pictures go to EDITOR_PICTURES.
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { freshServer, hooks, note } from './support/coordinator.ts';
import { editor, lastReached, list, openEditor, outline, pageScrolls, panel, row, side, SPONSOR, tab } from './support/editor.ts';
import { shapeOf, squareOne } from './support/requester.ts';

hooks('editor-look');
const PICTURES = process.env['EDITOR_PICTURES'] ?? fileURLToPath(new URL('./.artifacts/', import.meta.url));
const shot = (page: Page, name: string): Promise<unknown> => page.screenshot({ path: `${PICTURES}${name}.png` });
test.beforeAll(freshServer);

for (const [w, h] of [
  [1920, 950],
  [1440, 780],
  [1366, 650],
  [1200, 600],
] as const) {
  test(`three panes at ${w}x${h}: the page does not scroll and each pane can be read to its end`, async ({ page }) => {
    await openEditor(page, [w, h]);
    await shot(page, `after-${w}x${h}`);
    expect(await pageScrolls(page)).toBe(false);
    for (const p of [list(page), editor(page)]) await expect.poll(() => lastReached(p)).toBe(true);
    for (const name of [/^Preview/, /^Checks/, /^Changes/]) {
      await tab(page, name).click();
      await expect.poll(() => lastReached(panel(page))).toBe(true);
      expect(squareOne(await shapeOf(page))).toEqual([]);
    }
    // the panes sit side by side, inside the window
    const boxes = await Promise.all([outline(page), editor(page), side(page)].map((l) => l.boundingBox()));
    note(`editor-${w}x${h}`, 'panes', boxes);
    expect(boxes[0]!.x + boxes[0]!.width).toBeLessThan(boxes[1]!.x);
    expect(boxes[1]!.x + boxes[1]!.width).toBeLessThan(boxes[2]!.x);
    expect(boxes[2]!.x + boxes[2]!.width).toBeLessThanOrEqual(w);
    for (const b of boxes) expect(b!.y + b!.height).toBeLessThanOrEqual(h);
  });
}

test('a routing rule has four tabs in one row, nothing cut off', async ({ page }) => {
  await openEditor(page, [1440, 780], '?area=routingRule&item=security');
  await expect(tab(page, /^Try this rule/)).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Tried on the rules alone.')).toBeVisible({ timeout: 15_000 });
  const tabs = await page
    .getByRole('tab')
    .evaluateAll((all) =>
      all.map((t) => ({
        top: Math.round(t.getBoundingClientRect().top),
        right: t.getBoundingClientRect().right,
        over: t.scrollWidth - t.clientWidth,
        h: t.getBoundingClientRect().height,
      })),
    );
  note('editor-rule', 'tabs', tabs);
  expect(new Set(tabs.map((t) => t.top)).size).toBe(1);
  expect(new Set(tabs.map((t) => Math.round(t.h))).size).toBe(1);
  expect(Math.max(...tabs.map((t) => t.right))).toBeLessThanOrEqual((await side(page).boundingBox())!.x + (await side(page).boundingBox())!.width);
  expect(tabs.every((t) => t.over <= 0)).toBe(true);
  expect(squareOne(await shapeOf(page))).toEqual([]);
  await shot(page, 'rule-1440x780');
});

test('the publish step and the versions open in the middle pane, with one red button', async ({ page }) => {
  for (const [w, h] of [
    [1440, 780],
    [1366, 650],
    [800, 900],
    [1440, 560],
    [390, 844],
    [320, 640],
  ] as const) {
    await openEditor(page, [w, h]);
    const box = editor(page).getByRole('textbox', { name: 'Short name' });
    await box.fill(`Owner ${w}`);
    await box.blur();
    await expect(page.getByText(/^Saved /)).toBeVisible();
    const discard = page.getByRole('button', { name: 'Discard draft…' });
    const before = await discard.boundingBox();
    const pressed = (await page.getByRole('button', { name: 'Publish…' }).boundingBox())!;
    await page.getByRole('button', { name: 'Publish…' }).click();
    const step = page.getByRole('region', { name: /^Publish IT request/ });
    await expect(step.getByRole('heading', { name: /^Publish IT request/ })).toBeFocused();
    expect(await discard.boundingBox()).toEqual(before); // it does not slide under the pointer
    // nor does anything else that can be pressed come under it, wherever on the button it was
    const under = await page.evaluate(
      (b) =>
        [0.02, 0.5, 0.98]
          .flatMap((x) =>
            [0.02, 0.5, 0.98].map(
              (y) => document.elementFromPoint(b.x + b.width * x, b.y + b.height * y)?.closest('button, a, input, textarea, select, summary')?.textContent ?? '',
            ),
          )
          .filter(Boolean),
      pressed,
    );
    expect(under, `${w}x${h}`).toEqual([]);
    const shape = await shapeOf(page);
    expect(squareOne(shape)).toEqual([]);
    expect(shape.red).toEqual(['Publish IT request version 2']);
    if (w >= 900 && h >= 600) expect(await pageScrolls(page)).toBe(false);
    await shot(page, `publish-${w}x${h}`);
    await step.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('button', { name: 'Publish…' })).toBeFocused();
    await page.getByRole('button', { name: 'Version history' }).click();
    await expect(page.getByRole('heading', { name: 'Versions' })).toBeFocused();
    expect(squareOne(await shapeOf(page))).toEqual([]);
    await shot(page, `versions-${w}x${h}`);
  }
});

test("two panes at 1024x768 and 900x600: the third opens in the middle's place from a button with the counts", async ({ page }) => {
  for (const [w, h] of [
    [1024, 768],
    [900, 600],
  ] as const) {
    await openEditor(page, [w, h]);
    await expect(side(page)).toHaveCount(0);
    expect(await pageScrolls(page)).toBe(false);
    for (const p of [list(page), editor(page)]) await expect.poll(() => lastReached(p)).toBe(true);
    expect(squareOne(await shapeOf(page))).toEqual([]);
    await shot(page, `after-${w}x${h}`);
    await page.getByRole('button', { name: 'Preview and checks: 0 errors, 9 warnings' }).click();
    await expect(tab(page, /^Checks/)).toHaveAttribute('aria-selected', 'true');
    await expect.poll(() => lastReached(panel(page))).toBe(true);
    expect(squareOne(await shapeOf(page))).toEqual([]);
    await shot(page, `after-${w}x${h}-checks`);
    await panel(page)
      .getByRole('button', { name: /^Go to it/ })
      .nth(2)
      .click();
    await expect(editor(page).getByRole('heading', { level: 2 }).first()).toBeFocused();
  }
});

test('one column under 900 wide or 600 tall: ordinary page scrolling, everything there', async ({ page }) => {
  for (const [w, h] of [
    [800, 900],
    [390, 844],
    [320, 640],
    [1440, 560],
  ] as const) {
    await openEditor(page, [w, h]);
    expect(await pageScrolls(page)).toBe(true);
    expect(squareOne(await shapeOf(page))).toEqual([]);
    // nothing scrolls inside the page (a long text box aside)
    expect(
      await page.evaluate(() => [...document.querySelectorAll('main [role="group"], main [role="region"]')].filter((e) => getComputedStyle(e).overflowY === 'auto').length),
    ).toBe(0);
    await shot(page, `after-${w}x${h}`);
    await outline(page)
      .getByRole('button', { name: /^Outline: Business owner/ })
      .click();
    await row(page, /^When is the solution needed/).click();
    await expect(editor(page).getByRole('heading', { name: 'When is the solution needed?' })).toBeFocused();
    await expect(editor(page).getByRole('heading', { name: 'When is the solution needed?' })).toBeInViewport();
    await panel(page)
      .getByRole('button', { name: /^Go to it/ })
      .last()
      .scrollIntoViewIfNeeded();
    await panel(page)
      .getByRole('button', { name: /^Go to it/ })
      .last()
      .click();
    await expect(editor(page).getByRole('heading', { level: 2 }).first()).toBeInViewport();
  }
  await openEditor(page, [390, 844], SPONSOR);
});
