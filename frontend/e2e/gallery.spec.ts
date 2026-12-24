// ARCH-evidence-desk T17a: the design gallery in a real browser (jsdom cannot check colour contrast). The new sections must have no
// contrast failure at any width and no sideways scroll. Screenshots go next to the baseline ones for people to look at.
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { settle, signInAs } from './support/app.ts';
import { WIDTHS } from './support/measure.ts';

const SHOTS = fileURLToPath(new URL('./.artifacts/screenshots/', import.meta.url));

const NEW_SECTIONS = ['Colours by meaning', 'Buttons', 'Links', 'AI draft'];

test.describe('design gallery', () => {
  test.beforeAll(() => mkdirSync(SHOTS, { recursive: true }));
  for (const w of WIDTHS) {
    test(`gallery at ${w.name}`, async ({ page }) => {
      await page.setViewportSize({ width: w.width, height: w.height });
      await signInAs(page, 'sam-ortiz');
      await page.goto('/gallery');
      await settle(page);
      await page.screenshot({ path: `${SHOTS}gallery-${w.name}.png`, fullPage: true });
      for (const name of NEW_SECTIONS) {
        await expect(page.getByRole('group', { name, exact: true })).toBeVisible();
      }
      // Only the sections this task owns: the rest of the gallery is older and is not measured here.
      let axe = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']);
      for (const name of NEW_SECTIONS) axe = axe.include(`[role="group"][aria-label="${name}"]`);
      const found = (await axe.analyze()).violations.map((v) => `${v.id} x${v.nodes.length}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`);
      expect(found, 'axe failures, colour contrast included').toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    });
  }
});
