// ARCH-all-screens S19, screen 3, checks f, g and h: axe, layout at every width, and the keyboard alone. Helpers: support/governance.ts.
import { expect, test, type Page } from '@playwright/test';
import { freshServer, hooks, note, redButtons } from './support/coordinator.ts';
import { G, SIZES, mainText, openGovernance, recordButton, staged } from './support/governance.ts';
import { axeCounts } from './support/measure.ts';

hooks('governance-look');

const widthsForAxe = [SIZES.desk, SIZES.tablet, SIZES.phone] as const;
const sideways = (page: Page): Promise<number> => page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth, document.body.scrollWidth - document.documentElement.clientWidth));

test.describe('check f: axe is clean (and the two aria-hidden-focus failures are gone)', () => {
  test.beforeAll(freshServer);
  for (const size of widthsForAxe) {
    test(`governance, with the calendar opened and closed, and decided, at ${size[0]}`, async ({ page }) => {
      const id = await staged();
      await openGovernance(page, id, 'bea-lin', size);
      // `open: true` is the calendar drawn: only the aria-hidden-focus rule is enforced there (the shared date picker's own day buttons raise
      // label-content-name-mismatch while it is open; that is reported in the notes, it is not this page's). Everywhere else axe must be clean.
      const at = async (what: string, open = false): Promise<void> => {
        const r = await axeCounts(page);
        note('f', `${size[0]} ${what}`, r);
        expect.soft(r.otherRules['aria-hidden-focus'] ?? 0, `${what}: no aria-hidden-focus`).toBe(0);
        if (open) return;
        expect.soft(r.otherAxe, `${what}: other axe failures ${JSON.stringify(r.otherRules)}`).toBe(0);
        expect.soft(r.contrast, `${what}: contrast failures`).toBe(0);
      };
      await at('governance');
      await page.getByRole('combobox').first().click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await at('calendar open', true);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await page.waitForTimeout(400);
      await at('calendar closed');
      await page.getByRole('radio', { name: 'Approved', exact: true }).check();
      await recordButton(page).click();
      await expect(page.getByText('Recorded by').first()).toBeVisible({ timeout: 15_000 });
      await page.waitForTimeout(500);
      await at('decided');
    });
  }
});

test.describe('check g: layout', () => {
  test.beforeAll(freshServer);
  for (const size of [SIZES.narrow, SIZES.phone, SIZES.tablet, SIZES.edge, SIZES.desk]) {
    test(`no sideways scroll at ${size[0]}`, async ({ page }) => {
      const id = await staged();
      await openGovernance(page, id, 'bea-lin', size);
      const px = await sideways(page);
      note('g', `${size[0]}: sideways px`, px);
      expect(px).toBe(0);
      await page.getByRole('radio', { name: 'Needs further investigation', exact: true }).check();
      expect(await sideways(page), 'also with the sentence under the button').toBe(0);
    });
  }
  for (const size of [SIZES.edge, SIZES.laptop, SIZES.desk]) {
    test(`two panes at ${size.join('x')}`, async ({ page }) => {
      await openGovernance(page, await staged(), 'bea-lin', size);
      const boxes = await page.locator('[data-pane-body]').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }));
      note('g', `${size.join('x')}: panes`, boxes);
      expect(boxes.length, 'two panes').toBe(2);
      expect(boxes[1]!.x, 'side by side').toBeGreaterThan(boxes[0]!.x + boxes[0]!.w - 2);
      expect(Math.abs(boxes[1]!.y - boxes[0]!.y), 'at the same height').toBeLessThan(40);
      expect(await page.getByRole('button', { name: G.goToDecision }).count(), 'no link to the decision beside it').toBe(0);
    });
  }
  for (const size of [SIZES.tablet, SIZES.phone]) {
    test(`one column at ${size[0]}, and "Go to the decision" moves the focus there`, async ({ page }) => {
      await openGovernance(page, await staged(), 'bea-lin', size);
      const boxes = await page.locator('[data-pane-body]').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }));
      note('g', `${size[0]}: panes`, boxes);
      if (boxes.length === 2) expect(boxes[1]!.y, 'one under the other').toBeGreaterThanOrEqual(boxes[0]!.y + boxes[0]!.h - 2);
      const go = page.getByRole('button', { name: G.goToDecision });
      await expect(go).toBeVisible();
      await go.click();
      const where = await page.evaluate(() => {
        const a = document.activeElement;
        const rec = document.getElementById('record');
        return { inside: rec !== null && a !== null && rec.contains(a), what: `${a?.tagName ?? ''} ${a?.getAttribute('type') ?? ''} ${(a?.textContent ?? '').trim().slice(0, 30)}` };
      });
      note('g', `${size[0]}: focus after "Go to the decision"`, where);
      expect(where.inside, `focus is in the decision (${where.what})`).toBe(true);
    });
  }
  test('the record button is in view at 1366x768 without page scroll, and it is the only red button', async ({ page }) => {
    await openGovernance(page, await staged(), 'bea-lin', SIZES.laptop);
    const inView = async (what: string): Promise<void> => {
      const b = await recordButton(page).boundingBox();
      const scrolled = await page.evaluate(() => window.scrollY);
      note('g', `1366x768 ${what}: button box / page scroll`, [b, scrolled]);
      expect(b, `${what}: the button is drawn`).not.toBeNull();
      expect(b!.y + b!.height, `${what}: its bottom is inside the window`).toBeLessThanOrEqual(768);
      expect(b!.y, `${what}: and its top`).toBeGreaterThanOrEqual(0);
      expect(scrolled, `${what}: the page has not scrolled`).toBe(0);
    };
    await inView('nothing chosen');
    expect((await redButtons(page)).length, 'nothing chosen: at most one red button').toBeLessThanOrEqual(1);
    await page.getByRole('radio', { name: 'Declined', exact: true }).check();
    await page.waitForTimeout(300);
    await inView('an outcome chosen');
    const reds = await redButtons(page);
    note('g', 'red buttons with an outcome chosen', reds);
    expect(reds, 'one red main button').toHaveLength(1);
  });
});

test.describe('check h: keyboard only', () => {
  test.beforeAll(freshServer);
  test('choose, record, read back', async ({ page }) => {
    const id = await staged();
    await openGovernance(page, id, 'bea-lin', SIZES.laptop);
    const focused = (): Promise<string> => page.evaluate(() => { const a = document.activeElement as HTMLInputElement | null; return `${a?.tagName ?? ''}|${a?.type ?? ''}|${a?.value ?? ''}|${(a?.getAttribute('aria-label') ?? a?.textContent ?? '').trim().slice(0, 40)}`; });
    // Tab to the outcome group: the first of its four radios
    let found = false;
    for (let i = 0; i < 60 && !found; i++) {
      await page.keyboard.press('Tab');
      const f = await focused();
      if (/^INPUT\|radio\|(approved|declined|deferred|furtherInvestigation)\|/.test(f)) found = true;
    }
    note('h', 'reached the outcomes with Tab', await focused());
    expect(found, 'Tab reaches the outcome radios').toBe(true);
    // the focused radio is the group's: move to "Declined" with the arrow keys
    for (let i = 0; i < 4 && !(await focused()).includes('|declined|'); i++) await page.keyboard.press('ArrowDown');
    expect(await focused(), 'the arrow keys reach "Declined"').toContain('|declined|');
    await expect(page.getByRole('radio', { name: 'Declined', exact: true }), 'and it is chosen').toBeChecked();
    // on to the button
    let onButton = false;
    for (let i = 0; i < 20 && !onButton; i++) {
      await page.keyboard.press('Tab');
      onButton = /^BUTTON\|.*\|Record decision/.test(await focused());
    }
    expect(onButton, 'Tab reaches "Record decision"').toBe(true);
    await page.keyboard.press('Enter');
    await expect(page.getByText('Recorded by').first()).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(600);
    const after = await page.evaluate(() => ({ text: (document.activeElement?.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 100), tag: document.activeElement?.tagName ?? '' }));
    note('h', 'focus after recording', after);
    expect(after.text, 'the focus is on the words that say it was recorded').toMatch(/was recorded/);
    expect(await mainText(page), 'and the decision reads back').toMatch(/What was the decision\?\s*Declined/);
  });
});
