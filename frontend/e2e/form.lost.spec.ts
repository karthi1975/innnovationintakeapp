// ARCH-all-screens S30 (c): Send (the check page) and Reply (the reply page) when the answer is lost. NOTE-send-and-reply-lost-answer.
// For each: taken (the server got it, the answer was lost), not taken (it never got there), pressed twice, offline, and Reload failing once.
// Always: at most one request goes out while the page is in doubt, the text stays, the receipt is right, and the server holds exactly one.
import { expect, test, type BrowserContext, type Page, type Route } from '@playwright/test';
import { REVIEW_API } from './support/domainReview.ts';
import { history } from './support/coordinator.ts';
import { ask, asRequester, DESK, freshServer, hooks, make, note } from './support/requester.ts';

hooks('form-lost');
test.beforeAll(freshServer);

type Kind = 'send' | 'reply';
const KINDS: Record<Kind, { sendName: RegExp; sent: string; action: RegExp; path: (id: string) => string }> = {
  send: { sendName: /^Send to /, sent: 'Your request was sent', action: /^submit$|submitted|^send/i, path: (id) => `/submissions/${id}/review` },
  reply: { sendName: /^Send my answers to /, sent: 'Your answers were sent', action: /respondInfo|responded|info\.response|answered/i, path: (id) => `/submissions/${id}/respond` },
};
const REPLY_TEXT = 'Four wards, and the ward clerks read it each morning.';

async function setup(kind: Kind, page: Page): Promise<{ id: string; box: ReturnType<Page['getByRole']> | null }> {
  const id = await make(`Lost answer ${kind} ${Date.now() % 100000}`, kind === 'send');
  if (kind === 'reply') await ask(id);
  await asRequester(page, KINDS[kind].path(id), DESK);
  if (kind === 'send') {
    await expect(page.getByRole('heading', { level: 1, name: 'Check and send' })).toBeVisible();
    return { id, box: null };
  }
  const box = page.getByRole('textbox', { name: /Your response to the/ });
  await box.fill(REPLY_TEXT);
  await expect(page.getByText('Saved').first()).toBeVisible();
  return { id, box };
}

/** The transitions the server got, from its own history (not from what the page counted). */
async function reached(id: string, kind: Kind): Promise<number> {
  const h = await history(id);
  return h.filter((e) => KINDS[kind].action.test(e.action)).length;
}

interface Tap {
  /** Requests of the transition the page sent (whether or not they got through). */
  sent: number;
  /** While above 0 every read of the request is refused (Reload failing); the page tries a few times by itself, so it is set and then cleared by hand. */
  failReads: number;
  /** Reads that were refused. */
  refused: number;
}

/**
 * The transition is lost: with `taken` it goes to the server first and the answer is thrown away; without, it never goes.
 * `times` presses are lost, later ones go through. Reads of the request can be made to fail (`tap.failReads`).
 */
async function lose(context: BrowserContext, page: Page, id: string, taken: boolean, times = 1): Promise<Tap> {
  const tap: Tap = { sent: 0, failReads: 0, refused: 0 };
  await page.route(/\/api\/submissions\/[^/]+\/transitions$/, async (route: Route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    tap.sent += 1;
    if (tap.sent > times) return route.fallback();
    if (taken) await route.fetch({ url: `${REVIEW_API}${new URL(route.request().url()).pathname}` });
    return route.abort('failed');
  });
  await page.route(new RegExp(`/api/submissions/${id}$`), async (route: Route) => {
    if (route.request().method() === 'GET' && tap.failReads > 0) {
      tap.refused += 1;
      return route.abort('failed');
    }
    return route.fallback();
  });
  void context;
  return tap;
}

const reload = (page: Page) => page.getByRole('button', { name: 'Reload', exact: true });

for (const kind of ['send', 'reply'] as const) {
  const K = KINDS[kind];
  test.describe(`${kind}: the answer is lost`, () => {
    test(`taken: the page says it could not tell, waits for Reload, a second press sends nothing, Reload shows the receipt, the server holds one`, async ({ page, context }) => {
      const { id } = await setup(kind, page);
      const tap = await lose(context, page, id, true);
      await page.getByRole('button', { name: K.sendName }).click();
      await expect(page.getByText('We could not tell whether it was sent.').first()).toBeVisible();
      note(`lost-${kind}`, 'what Send waits with', (await page.locator('main').innerText()).match(/First, press Reload\./)?.[0] ?? null);
      await expect(page.getByText('First, press Reload.').first()).toBeVisible();
      // pressed again (even forced) and again: nothing goes out
      await page.getByRole('button', { name: K.sendName }).click({ force: true });
      await page.getByRole('button', { name: K.sendName }).click({ force: true });
      expect(tap.sent).toBe(1);
      if (kind === 'reply') await expect(page.getByRole('textbox', { name: /Your response to the/ })).toHaveValue(REPLY_TEXT);
      await reload(page).first().click();
      await expect(page.getByRole('heading', { level: 1, name: K.sent })).toBeVisible({ timeout: 15_000 });
      expect(tap.sent).toBe(1);
      expect(await reached(id, kind)).toBe(1);
      await expect(page.getByText('Reference number')).toBeVisible();
    });

    test(`not taken: the page says it could not tell, Reload finds nothing was sent, the text is kept, Send works once`, async ({ page, context }) => {
      const { id } = await setup(kind, page);
      const tap = await lose(context, page, id, false);
      await page.getByRole('button', { name: K.sendName }).click();
      await expect(page.getByText('We could not tell whether it was sent.').first()).toBeVisible();
      await page.getByRole('button', { name: K.sendName }).click({ force: true });
      expect(tap.sent).toBe(1);
      expect(await reached(id, kind)).toBe(0);
      await reload(page).first().click();
      await expect(page.getByText('We could not tell whether it was sent.')).toHaveCount(0, { timeout: 15_000 });
      await expect(page.getByRole('heading', { level: 1, name: K.sent })).toHaveCount(0);
      if (kind === 'reply') await expect(page.getByRole('textbox', { name: /Your response to the/ })).toHaveValue(REPLY_TEXT);
      await page.getByRole('button', { name: K.sendName }).click();
      await expect(page.getByRole('heading', { level: 1, name: K.sent })).toBeVisible({ timeout: 15_000 });
      expect(tap.sent).toBe(2);
      expect(await reached(id, kind)).toBe(1);
    });

    test(`pressed twice at once: one request goes out`, async ({ page }) => {
      const { id } = await setup(kind, page);
      let n = 0;
      await page.route(/\/api\/submissions\/[^/]+\/transitions$/, async (route) => {
        if (route.request().method() !== 'POST') return route.fallback();
        n += 1;
        await new Promise((r) => setTimeout(r, 1200));
        return route.fallback();
      });
      const send = page.getByRole('button', { name: K.sendName });
      await send.click();
      await send.click({ force: true }).catch(() => undefined);
      await send.dblclick({ force: true }).catch(() => undefined);
      await expect(page.getByRole('heading', { level: 1, name: K.sent })).toBeVisible({ timeout: 20_000 });
      expect(n).toBe(1);
      expect(await reached(id, kind)).toBe(1);
    });

    test(`offline: it says nothing was sent, the text stays, back online Send works once`, async ({ page, context }) => {
      const { id } = await setup(kind, page);
      await context.setOffline(true);
      await page.getByRole('button', { name: K.sendName }).click();
      await expect(page.getByText('You are offline, so nothing was sent.').first()).toBeVisible({ timeout: 15_000 });
      if (kind === 'reply') await expect(page.getByRole('textbox', { name: /Your response to the/ })).toHaveValue(REPLY_TEXT);
      expect(await reached(id, kind)).toBe(0);
      await context.setOffline(false);
      const send = page.getByRole('button', { name: K.sendName });
      await expect(page.getByText('You are offline, so nothing was sent.')).toHaveCount(0, { timeout: 20_000 }).catch(() => undefined);
      note(`lost-${kind}`, 'notice after the connection came back', (await page.locator('main').innerText()).match(/offline[^.]*\./i)?.[0] ?? null);
      await send.click();
      await expect(page.getByRole('heading', { level: 1, name: K.sent })).toBeVisible({ timeout: 20_000 });
      expect(await reached(id, kind)).toBe(1);
    });

    test(`taken, and Reload fails once: the notice stays and the text with it; the second Reload shows the receipt; the server holds one`, async ({ page, context }) => {
      const { id } = await setup(kind, page);
      const tap = await lose(context, page, id, true);
      await page.getByRole('button', { name: K.sendName }).click();
      await expect(page.getByText('We could not tell whether it was sent.').first()).toBeVisible();
      tap.failReads = 1; // every read fails until it is cleared
      await reload(page).first().click();
      // the page reads again by itself before it gives up, so every read of this press fails; the next press is the second
      await expect(page.getByText('We could not tell whether it was sent.').first()).toBeVisible();
      await expect.poll(() => tap.refused, { timeout: 10_000 }).toBeGreaterThan(0);
      await page.waitForTimeout(1500);
      tap.failReads = 0;
      await expect(page.getByText('We could not tell whether it was sent.').first()).toBeVisible();
      await expect(page.getByRole('heading', { level: 1, name: K.sent })).toHaveCount(0);
      if (kind === 'reply') await expect(page.getByRole('textbox', { name: /Your response to the/ })).toHaveValue(REPLY_TEXT);
      await page.getByRole('button', { name: K.sendName }).click({ force: true });
      expect(tap.sent).toBe(1);
      await reload(page).first().click();
      await expect(page.getByRole('heading', { level: 1, name: K.sent })).toBeVisible({ timeout: 15_000 });
      expect(tap.sent).toBe(1);
      expect(await reached(id, kind)).toBe(1);
    });
  });
}
