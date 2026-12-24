// ARCH-all-screens S16: QA-wave2 H1. With a typed step on the page, Details can be closed (Close, Escape, a click beside it) and the words stay in
// their step. The page refuses only when the typed step is inside Details itself: then Details stays, the words are kept, and Cancel leads out.
// Words and helpers: support/coordinator.ts.
import { expect, test, type Page } from '@playwright/test';
import { SIZES, W, doneNote, fresh, freshServer, hooks, inDomainReview, note, open } from './support/coordinator.ts';

hooks('details');

const WORDS = 'Words typed before Details was opened.';
const STEPS: { name: string; typeIt: (page: Page) => Promise<() => Promise<string[]>> }[] = [
  {
    name: 'a typed step in the foot (Request more information)',
    typeIt: async (page) => {
      await page.getByRole('button', { name: W.ask }).click();
      await page.getByRole('textbox').last().fill(WORDS);
      return async () => page.getByRole('textbox').evaluateAll((els) => els.map((e) => (e as HTMLTextAreaElement).value));
    },
  },
  {
    name: 'a typed domain step (add Legal)',
    typeIt: async (page) => {
      await page.getByRole('button', { name: W.chip('Legal') }).click();
      await page.getByRole('textbox', { name: W.reasonBox }).fill(WORDS);
      return async () => page.getByRole('textbox').evaluateAll((els) => els.map((e) => (e as HTMLTextAreaElement).value));
    },
  },
];
const CLOSERS: { name: string; close: (page: Page) => Promise<void> }[] = [
  { name: 'Close', close: (p) => p.getByRole('dialog').getByRole('button', { name: /^Close$/ }).click({ timeout: 4000 }) },
  { name: 'Escape', close: (p) => p.keyboard.press('Escape') },
  { name: 'a click beside it', close: (p) => p.mouse.click(4, 4) },
];

test.describe('H1: Details can be closed with a typed step on the page', () => {
  test.beforeAll(freshServer);
  for (const size of [SIZES.laptop, SIZES.phone]) {
    for (const step of STEPS) {
      for (const closer of CLOSERS) {
        test(`${step.name}, ${closer.name}, at ${size.join('x')}`, async ({ page }) => {
          await open(page, await fresh(), 'bea-lin', size);
          const boxes = await step.typeIt(page);
          await page.getByRole('button', { name: W.details }).click();
          await expect(page.getByRole('dialog')).toBeVisible();
          await closer.close(page).catch(() => undefined);
          await page.waitForTimeout(900);
          const dialogs = await page.getByRole('dialog').count();
          const words = await boxes();
          note('H1', `${step.name}, ${closer.name}, ${size.join('x')}: dialogs left / boxes`, [dialogs, words]);
          expect(dialogs, 'Details is closed').toBe(0);
          expect(words, 'the typed words are still in their step').toContain(WORDS);
        });
      }
    }
    test(`typed inside Details: Close is refused, the words are kept, Cancel leads out, at ${size.join('x')}`, async ({ page }) => {
      await open(page, await inDomainReview(['security']), 'bea-lin', size);
      await page.getByRole('button', { name: W.details }).click();
      await page.getByRole('button', { name: W.backToCoordinator }).click();
      const reason = 'A reason typed inside Details.';
      await page.getByRole('dialog').getByRole('textbox').last().fill(reason);
      await page.getByRole('dialog').getByRole('button', { name: /^Close$/ }).click({ timeout: 4000 }).catch(() => undefined);
      await page.waitForTimeout(800);
      const stayed = await page.getByRole('dialog').count();
      const kept = stayed > 0 ? await page.getByRole('dialog').getByRole('textbox').last().inputValue() : '';
      note('H1', `typed inside Details ${size.join('x')}: dialogs after Close / words`, [stayed, kept]);
      expect(stayed, 'Details stays open').toBeGreaterThan(0);
      expect(kept, 'the words are kept').toBe(reason);
      await page.getByRole('dialog').getByRole('button', { name: W.cancel }).click();
      await page.getByRole('dialog').getByRole('button', { name: /^Close$/ }).click({ timeout: 4000 });
      await expect(page.getByRole('dialog')).toHaveCount(0);
    });
  }

  test('after a step done inside Details, focus is on the done note, not on the Details button', async ({ page }) => {
    await open(page, await inDomainReview(['security']));
    await page.getByRole('button', { name: W.details }).click();
    await page.getByRole('button', { name: W.backToCoordinator }).click();
    await page.getByRole('dialog').getByRole('textbox').last().fill('A reason, then the step is done.');
    await page.getByRole('dialog').getByRole('button', { name: /^Back to the intake coordinator$/ }).click();
    await expect(doneNote(page)).toBeVisible({ timeout: 8000 });
    await page.waitForTimeout(600);
    const where = await page.evaluate(() => {
      const a = document.activeElement;
      return { tag: a?.tagName ?? '', text: (a?.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 80), role: a?.getAttribute('role') ?? '', label: a?.getAttribute('aria-label') ?? '' };
    });
    const onNote = await doneNote(page).evaluate((n) => n.contains(document.activeElement) || n === document.activeElement || (document.activeElement?.contains(n) ?? false) && document.activeElement !== document.body);
    note('H1', 'focus after a step done in Details: element / on the done note', [where, onNote]);
    expect(onNote, `focus is on the done note (focus is on: ${JSON.stringify(where)})`).toBe(true);
    expect(where.text.startsWith('Details') || where.label.startsWith('Details'), 'focus is not on the Details button').toBe(false);
  });
});
