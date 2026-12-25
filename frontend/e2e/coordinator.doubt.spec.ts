// ARCH-all-screens S24, acceptance 5: a staff step on the coordinator page whose answer is lost (the connection drops, or the server answers with a
// fault). The page says "We could not tell whether it was done.", keeps what was typed, does not offer the step again before the page has been read
// again, keeps the doubt while Reload is pressed offline, and settles it when Reload is pressed online. One write only reaches the server.
// Words: components/reviewer/LostNotice.tsx. Helpers: support/coordinator.ts, support/governance.ts (writes seen).
import { expect, test } from '@playwright/test';
import { REVIEW_API, openReview, useReviewApi } from './support/domainReview.ts';
import { W, fresh, freshServer, hooks, inDomainReview, note, open, ws } from './support/coordinator.ts';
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

// ── a typed answer while a write is in doubt ──────────────────────────────────────────────────────────────────────────────────────────────
// The sample IT request type has no stage form for the coordinator (the workspace has no editable view, and the coordinator cannot save the questions of an IT
// domain), so the typed answer of these checks is a domain question typed by its reviewer on the review page, which keeps its answers the same way
// (saved when the person leaves the box, held while a lost answer is in doubt). The coordinator-page version of this check exists only in the unit tests.

const ANSWER = 'Moderate, because it sits on the hospital network.';
const writesOf = (page: import('@playwright/test').Page): { path: string; body: string; status?: number; said?: string }[] => {
  const seen: { path: string; body: string; status?: number; said?: string }[] = [];
  page.on('request', (r) => {
    if (r.method() === 'PATCH' && /\/doors\/answers$/.test(r.url())) seen.push({ path: new URL(r.url()).pathname, body: r.postData() ?? '' });
  });
  page.on('response', (res) => {
    const w = seen.find((x) => x.status === undefined && res.request().postData() === x.body);
    if (w && res.request().method() === 'PATCH') {
      w.status = res.status();
      void res.text().then((t) => (w.said = t.slice(0, 160)), () => undefined);
    }
  });
  return seen;
};
const typedBox = (page: import('@playwright/test').Page) => page.locator('[data-question-id="sec.riskClass"] textarea').first();
const saved = async (id: string): Promise<unknown> => JSON.stringify(await (await fetch(`${REVIEW_API}/api/submissions/${id}/doors`, { headers: { 'X-Local-Persona': 'reviewer-security' } })).json());

for (const taken of [true, false]) {
  test(`5c: ${taken ? 'the server saved the answer' : 'the server never got it'} and the answer was lost: doubt, Reload offline keeps it, Reload online settles it; the words are there and saved once`, async ({ page, context }) => {
    const id = await inDomainReview(['security']);
    await openReview(page, 'security', id);
    const writes = writesOf(page);
    await page.route(/\/doors\/answers$/, async (route) => {
      if (taken) {
        const u = new URL(route.request().url());
        await route.fetch({ url: `${REVIEW_API}${u.pathname}${u.search}` });
      }
      await route.abort('connectionreset');
    });
    await typedBox(page).fill(ANSWER);
    await page.locator('h1').first().click();
    await expect(page.getByText(/We could not tell whether it was (saved|done)/).first()).toBeVisible({ timeout: 15_000 });
    await page.unroute(/\/doors\/answers$/);
    await useReviewApi(context);
    await expect(typedBox(page), 'the words stay in the box').toHaveValue(ANSWER);
    await context.setOffline(true);
    await page.getByRole('button', { name: 'Reload' }).first().click();
    await expect(page.getByText(/still not known|could not be read yet/).first()).toBeVisible({ timeout: 15_000 });
    await expect(typedBox(page)).toHaveValue(ANSWER);
    await context.setOffline(false);
    await page.waitForTimeout(1500);
    if ((await page.getByText(/We could not tell whether it was/).count()) > 0) await page.getByRole('button', { name: 'Reload' }).first().click({ timeout: 3000 }).catch(() => undefined);
    await expect(page.getByText(/We could not tell whether it was/)).toHaveCount(0, { timeout: 15_000 });
    await expect(typedBox(page), 'the words are still there after Reload').toHaveValue(ANSWER);
    await expect.poll(async () => String(await saved(id)).includes('Moderate, because it sits on the hospital network.'), { timeout: 15_000, message: 'the answer is saved on the server' }).toBe(true);
    note('5c', `taken=${taken}: writes`, writes);
    // the page sends what it held once more after Reload; when the server already had it, it saves nothing again (the answer stays at revision 1)
    expect(writes.length, 'the lost write and, after Reload, the held one').toBe(2);
    expect(String(await saved(id)), 'the answer was saved once on the server: revision 1').toMatch(/"sec\.riskClass":1[,}]/);
  });
}
