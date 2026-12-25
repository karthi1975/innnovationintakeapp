// ARCH-all-screens S19, screen 3, checks c, d and e: sending to governance lives on the coordinator page; the decided state and reopening; a choice
// not recorded warns before leaving. Words and helpers: support/governance.ts, support/coordinator.ts.
import { expect, test } from '@playwright/test';
import { W, foot, freshServer, hooks, inDomainReview, note, open, signIn, ws } from './support/coordinator.ts';
import { G, backInGovernance, chosenOutcomes, mainText, openGovernance, outcome, reopenedToDomains, staged, todayWords } from './support/governance.ts';

hooks('governance-flow');

test.describe('check c: "Send to governance" is on the coordinator page only', () => {
  test.beforeAll(freshServer);
  test('not on the governance page', async ({ page }) => {
    const id = await staged();
    await openGovernance(page, id);
    const n = await page.getByRole('button', { name: G.sendToGovernance }).count() + (await page.getByRole('link', { name: G.sendToGovernance }).count());
    note('c', 'buttons or links named "Send to governance" on the governance page', n);
    expect(n).toBe(0);
  });
  test('the address of a request still in domain review lands on the coordinator page, and Back does not bounce', async ({ page }) => {
    const id = await inDomainReview(['security']);
    await signIn(page, 'bea-lin');
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    await page.goto(`/submissions/${id}/governance`);
    await expect(page).toHaveURL(new RegExp(`/submissions/${id}/workspace$`));
    await expect(page.locator(W.foot)).toBeVisible();
    await page.goBack();
    await page.waitForTimeout(1500);
    const url = page.url();
    note('c', 'address after Back', url);
    expect(url, 'Back does not return to the governance address').not.toContain('/governance');
    expect(url, 'and does not bounce to the coordinator page').not.toContain('/workspace');
  });
  test('sending to governance from the coordinator page, then straight to the decision, stays on governance', async ({ page }) => {
    const id = await reopenedToDomains();
    await open(page, id);
    await foot(page).getByRole('radio', { name: 'EAC' }).check();
    await page.getByRole('button', { name: W.sendToGovernance }).click();
    await expect.poll(async () => (await ws(id)).stage).toBe('governance');
    await page.goto(`/submissions/${id}/governance`);
    await expect(page.getByText('What was the decision?').first()).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(1000);
    expect(page.url(), 'still on governance').toMatch(/\/governance$/);
  });
});

test.describe('check d: decided, and reopened', () => {
  test.beforeAll(freshServer);
  test('decided: outcome, body, date and who recorded it; "Reopen…" for the admin only; a reopen with a reason works', async ({ page }) => {
    const id = await staged('decided');
    await openGovernance(page, id, 'bea-lin');
    await expect(page.getByText(/Recorded by .+, /).first(), 'who recorded it').toBeVisible({ timeout: 10_000 });
    const text = await mainText(page);
    note('d', 'decided, as the coordinator reads it', text.match(/The decision.{0,300}/)?.[0]);
    expect(text).toMatch(/Which governance body decided\?\s*EAC/);
    expect(text).toMatch(/What was the decision\?\s*Approved/);
    expect(text).toMatch(/When was the decision made\?\s*\S+/);
    expect(await page.getByRole('button', { name: G.reopen }).count(), 'the coordinator is not offered "Reopen…"').toBe(0);
    const admin = await page.context().newPage();
    await openGovernance(admin, id, 'ada-park');
    await expect(admin.getByRole('button', { name: G.reopen }), 'the admin is offered "Reopen…"').toBeVisible();
    await admin.getByRole('button', { name: G.reopen }).click();
    const confirm = admin.getByRole('button', { name: G.reopenConfirm });
    await confirm.click({ force: true });
    await admin.waitForTimeout(600);
    expect((await ws(id)).stage, 'no reason, nothing happens').toBe('decided');
    await admin.getByRole('textbox').last().fill('Reopened: the body asked for more facts.');
    await confirm.click();
    await expect.poll(async () => (await ws(id)).stage, { timeout: 10_000 }).toBe('triage');
    await expect(admin.getByText(/was reopened/).first()).toBeVisible();
  });
  test('after reopening and sending through to governance again, no outcome is chosen and the date is today', async ({ page }) => {
    const id = await backInGovernance();
    await openGovernance(page, id);
    const chosen = await chosenOutcomes(page);
    const today = await todayWords(page);
    const text = await mainText(page);
    note('d', 'second time round: outcomes on / the date line', [chosen, text.match(/Today, [^.]*\./)?.[0]]);
    expect(chosen, 'no outcome is chosen').toEqual([]);
    expect(text, 'the date is today').toContain(`Today, ${today}.`);
    await expect(page.getByText(G.chooseFirst).first()).toBeVisible();
    await expect(outcome(page, 'Approved')).not.toBeChecked();
  });
});

test.describe('check e: a choice not recorded is warned about before leaving', () => {
  test.beforeAll(freshServer);
  test('a chosen outcome warns on a link; Stay keeps it', async ({ page }) => {
    const id = await staged();
    await openGovernance(page, id);
    await outcome(page, 'Deferred').check();
    await page.getByRole('link', { name: /Request/ }).first().click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog, 'one warning').toHaveCount(1);
    note('e', 'the warning', (await dialog.innerText()).replace(/\s+/g, ' '));
    await dialog.getByRole('button', { name: G.warnStay }).click();
    await expect(page).toHaveURL(/\/governance$/);
    await expect(outcome(page, 'Deferred')).toBeChecked();
  });
  test('the prefilled date alone does not warn', async ({ page }) => {
    const id = await staged();
    await openGovernance(page, id);
    await page.getByRole('link', { name: /Request/ }).first().click();
    await page.waitForTimeout(800);
    expect(await page.getByRole('alertdialog').count(), 'no warning').toBe(0);
    await expect(page).toHaveURL(/\/workspace$/);
  });
});
