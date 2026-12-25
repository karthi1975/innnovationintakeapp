// ARCH-all-screens S24, acceptance 5: a staff step on the coordinator page whose answer is lost (the connection drops, or the server answers with a
// fault). The page says "We could not tell whether it was done.", keeps what was typed, does not offer the step again before the page has been read
// again, keeps the doubt while Reload is pressed offline, and settles it when Reload is pressed online. One write only reaches the server.
// Words: components/reviewer/LostNotice.tsx. Helpers: support/coordinator.ts, support/governance.ts (writes seen).
import { expect, test } from '@playwright/test';
import { REVIEW_API, useReviewApi } from './support/domainReview.ts';
import { W, fresh, freshServer, hooks, note, open, ws } from './support/coordinator.ts';
import { steps, watchWrites } from './support/governance.ts';

hooks('doubt');
test.beforeAll(freshServer);

const LOST = 'We could not tell whether it was done.';
const STILL = /The page could not be read yet, so it is still not known whether it was done\./;
const REASON = 'Out of scope, said clearly, and kept while the connection is gone.';

test('5a: the answer is lost after the server did the step: doubt, Reload offline keeps it, Reload online settles it, one write', async ({ page, context }) => {
  const id = await fresh();
  await open(page, id);
  const writes = watchWrites(page, id);
  await page.getByRole('button', { name: W.disqualify }).click();
  const box = page.getByRole('textbox', { name: /^Why is it being disqualified/ });
  await box.fill(REASON);
  // the server takes the write, and the page never hears
  await page.route(/\/transitions$/, async (route) => {
    const u = new URL(route.request().url());
    await route.fetch({ url: `${REVIEW_API}${u.pathname}${u.search}` });
    await route.abort('connectionreset');
  });
  await page.getByRole('button', { name: /^Disqualify$/ }).click();
  await expect(page.getByText(LOST).first()).toBeVisible();
  await page.unroute(/\/transitions$/);
  await expect(box, 'what was typed stays').toHaveValue(REASON);
  const send = page.getByRole('button', { name: /^Disqualify$/ });
  await expect(send.or(page.getByRole('button', { name: /Disqualify/ }).first()), 'the step is not offered again before Reload').toHaveAttribute('aria-disabled', 'true');
  await send.click({ force: true });
  expect(steps(writes, 'disqualify'), 'a press before Reload sends nothing').toHaveLength(1);
  await expect(page.getByText(/Reload first\./)).toBeVisible();

  // Reload with no connection: the doubt stays, and says why
  await useReviewApi(context);
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Reload' }).first().click();
  await expect(page.getByText(STILL)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(LOST).first()).toBeVisible();
  await expect(box).toHaveValue(REASON);
  note(5, 'offline Reload', await page.getByText(STILL).innerText());
  expect(steps(writes, 'disqualify')).toHaveLength(1);

  // and online it settles: the page now says what happened
  await context.setOffline(false);
  // the page may read again by itself when the connection returns (the Reload button then goes away while it is pressed): press it if it is still there
  await page.waitForTimeout(1500);
  const settledAlone = (await page.getByText(LOST).count()) === 0;
  note(5, 'the doubt settled by itself when the connection returned, before Reload was pressed', settledAlone);
  if (!settledAlone) await page.getByRole('button', { name: 'Reload' }).first().click({ timeout: 3000 }).catch(() => undefined);
  await expect(page.getByText(LOST)).toHaveCount(0, { timeout: 15_000 });
  expect((await ws(id)).stage, 'the server did it once').toBe('disqualified');
  await expect(page.locator('main')).toContainText('Not taken forward');
  expect(steps(writes, 'disqualify'), 'one write only').toHaveLength(1);
});

test('5b: the server answers with a fault and did nothing: doubt, Reload online settles it, the step can then be sent, one effect', async ({ page, context }) => {
  const id = await fresh();
  await open(page, id);
  const writes = watchWrites(page, id);
  await page.getByRole('button', { name: W.disqualify }).click();
  const box = page.getByRole('textbox', { name: /^Why is it being disqualified/ });
  await box.fill(REASON);
  await page.route(/\/transitions$/, (route) => route.fulfill({ status: 502, contentType: 'text/plain', body: 'Bad gateway' }));
  await page.getByRole('button', { name: /^Disqualify$/ }).click();
  await expect(page.getByText(LOST).first()).toBeVisible();
  await page.unroute(/\/transitions$/);
  await useReviewApi(context);
  await page.getByRole('button', { name: 'Reload' }).first().click();
  await expect(page.getByText(LOST)).toHaveCount(0, { timeout: 15_000 });
  expect((await ws(id)).stage, 'nothing was done').toBe('triage');
  await expect(box, 'what was typed still stays').toHaveValue(REASON);
  await page.getByRole('button', { name: /^Disqualify$/ }).click();
  await expect(page.getByText(/Disqualify: done\./).first()).toBeVisible();
  expect(steps(writes, 'disqualify'), 'one failed write, one that worked').toHaveLength(2);
  expect((await ws(id)).stage).toBe('disqualified');
});
