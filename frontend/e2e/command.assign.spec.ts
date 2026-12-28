// The command bar's "Assign to me" on the request's own page (B4): the words typed there are kept, and the page's next step is not refused as
// somebody else's change (the assign was this person's own).
import { expect, test } from '@playwright/test';
import { fresh, freshServer, hooks, open, W } from './support/coordinator.ts';
import { workList } from './support/queues.ts';

hooks('commandAssign');
test.beforeEach(freshServer);
const KEY = process.platform === 'darwin' ? 'Meta+k' : 'Control+k';
const bar = (page: import('@playwright/test').Page) => page.getByRole('dialog', { name: 'Find a request or page' });

test.describe("Assign to me from the bar, on the request's own page", () => {
  test('keeps the words typed there, and the next step on the page is not refused as "changed by someone else"', async ({ page }) => {
    const id = await fresh();
    await open(page, id);
    await page.getByRole('button', { name: W.ask }).click();
    const words = page.getByRole('textbox', { name: /^Your message to/ });
    await words.fill('Words I am still writing.');
    await page.keyboard.press(KEY);
    const ref = (await workList()).items.find((i) => i.id === id)!.reference;
    await page.keyboard.type(`${ref} assign to me`);
    await expect(page.getByRole('option', { name: /^Assign to me/ })).toHaveCount(1);
    await page.keyboard.press('Enter');
    await expect(page.getByText(/^(Assigned to you|Taken over from)/).first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(bar(page)).toHaveCount(0);
    await expect(words).toHaveValue('Words I am still writing.');
    // the page's own next step goes through: it does not say that somebody else changed the request
    await page.getByRole('button', { name: /^Request more information$/ }).click();
    await page.waitForTimeout(2000);
    const alerts = await page.getByRole('alert').allInnerTexts();
    expect(alerts.join(' | '), 'what the page says after the step').not.toMatch(/someone else|changed|not saved|could not|try again/i);
    await expect(page.getByText(/someone else|changed it first/i)).toHaveCount(0);
    await expect(page.getByText(W.changed)).toHaveCount(0);
    await expect(page.getByText(W.notSaved)).toHaveCount(0);
  });
});
