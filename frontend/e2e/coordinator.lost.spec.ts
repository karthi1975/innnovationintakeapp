// ARCH-all-screens S16: coordinator page checks, nothing typed is lost. Words and helpers: support/coordinator.ts.
import { expect, test, type Locator } from '@playwright/test';
import { SIZES, W, foot, fresh, freshServer, hooks, note, open, post, signIn, ws } from './support/coordinator.ts';
import { rowOf, workList } from './support/queues.ts';
import { useReviewApi } from './support/domainReview.ts';

hooks('lost');

// ══ check 3: nothing typed is lost ═══════════════════════════════════════════════════════════════════════════════════════════════════
test.describe('check 3: nothing typed is lost', () => {
  test.beforeAll(freshServer);

  test('3a: another step pressed while a reason is typed keeps the first open and the words, and says why', async ({ page }) => {
    const id = await fresh(true);
    await open(page, id);
    await page.getByRole('button', { name: W.ask }).click();
    const box = page.getByRole('textbox', { name: /^Your message to/ });
    await box.fill('A message that took a while to write.');
    // the foot shows only the open step; the other step on the page is the settle step of the kept check
    note('3a', 'the quiet steps offered while a step is open', await page.getByRole('button', { name: W.disqualify }).count());
    await page.getByRole('button', { name: W.addLegal }).click();
    await expect(box).toHaveValue('A message that took a while to write.');
    await expect(page.getByRole('textbox', { name: /^Why should/ })).toHaveCount(0);
    const said = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
    note('3a', 'what the page says after the second step was pressed', said.match(/[^.]*(not saved|finish|first|send or cancel)[^.]*\./i)?.[0] ?? null);
    expect(said).toMatch(/not saved|first|finish|send or cancel/i);
  });

  test('3b: a server fault on a save says it could not tell, keeps the words and the step open; after Reload pressing again works', async ({ page, context }) => {
    // Since the staff pages say "We could not tell" after a lost answer or a fault (5xx), a fault is no longer "It was not done": the step is held until Reload has read the page.
    const id = await fresh();
    await open(page, id);
    await page.getByRole('button', { name: W.disqualify }).click();
    const box = page.getByRole('textbox', { name: /^Why is it being disqualified/ });
    await box.fill('Out of scope, said clearly.');
    let fail = true;
    await context.route(/\/transitions$/, (route) => (fail ? route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'INTERNAL', message: 'The server could not save this.' } }) }) : route.fallback()));
    await page.getByRole('button', { name: /^Disqualify$/ }).click();
    await expect(page.getByText('We could not tell whether it was done.').first()).toBeVisible();
    await expect(box).toHaveValue('Out of scope, said clearly.');
    expect((await ws(id)).stage).toBe('triage');
    fail = false;
    await context.unroute(/\/transitions$/);
    await useReviewApi(context);
    await page.getByRole('button', { name: 'Reload' }).first().click();
    await expect(page.getByText('We could not tell whether it was done.')).toHaveCount(0, { timeout: 15_000 });
    await expect(box).toHaveValue('Out of scope, said clearly.');
    await page.getByRole('button', { name: /^Disqualify$/ }).click();
    await expect(page.getByText(/Disqualify: done\./).first()).toBeVisible();
  });

  test('3c: a 409 from another person says so, keeps the words, and Reload brings the new state', async ({ page }) => {
    const id = await fresh();
    await open(page, id);
    await page.getByRole('button', { name: W.ask }).click();
    const box = page.getByRole('textbox', { name: /^Your message to/ });
    await box.fill('My message, typed before the change.');
    // somebody else changes the request
    await post(`/api/submissions/${id}/routing/add`, 'ada-park', { domains: ['data'], reason: 'Somebody else.', expectedVersion: (await ws(id)).version }).catch(() => undefined);
    await page.getByRole('button', { name: /^Request more information$/ }).click();
    await expect(page.getByText(W.changed).first()).toBeVisible();
    await expect(box).toHaveValue('My message, typed before the change.');
    await page.getByRole('button', { name: /^Reload/ }).first().click();
    await expect(page.getByRole('textbox', { name: /^Your message to/ })).toHaveValue('My message, typed before the change.');
  });

  test('3d: crossing 1024 x 660 both ways keeps a reason typed in a box', async ({ page }) => {
    const id = await fresh();
    await open(page, id, 'bea-lin', SIZES.laptop);
    await page.getByRole('button', { name: W.ask }).click();
    const box = (): Locator => page.getByRole('textbox', { name: /^Your message to/ });
    await box().fill('Typed at the wide size.');
    for (const size of [[1024, 659], [1366, 768], [1023, 660], [1024, 660], [390, 844], [1440, 900]] as const) {
      await page.setViewportSize({ width: size[0], height: size[1] });
      await expect(box(), `after ${size.join('x')}`).toHaveValue('Typed at the wide size.');
    }
    await box().focus();
    await page.setViewportSize({ width: 1024, height: 659 });
    await expect(box()).toBeFocused();
  });

  test('3e: leaving with a reason typed: one warning from a link, the back button and the menu; Stay keeps it', async ({ page }) => {
    const id = await fresh();
    const item = (await workList()).items.find((i) => i.id === id)!;
    await page.setViewportSize({ width: SIZES.laptop[0], height: SIZES.laptop[1] });
    await signIn(page, 'bea-lin');
    await page.goto('/');
    await rowOf(page, item.reference).first().click();
    await expect(page).toHaveURL(/workspace$/);
    await expect(foot(page)).toBeVisible();
    await page.getByRole('button', { name: W.ask }).click();
    const box = page.getByRole('textbox', { name: /^Your message to/ });
    await box.fill('Do not lose this.');
    const leaves: [string, () => Promise<void>][] = [
      ['link "Work queue"', () => page.getByRole('link', { name: W.back }).click()],
      ['menu "My requests"', () => page.getByRole('link', { name: 'My requests' }).click()],
    ];
    const seen: string[] = [];
    for (const [name, act] of leaves) {
      await act();
      const dialog = page.getByRole('alertdialog');
      await expect(dialog, name).toBeVisible();
      seen.push(`${name}: ${await dialog.count()} warning`);
      await dialog.getByRole('button', { name: W.leaveStay }).click();
      await expect(dialog).toHaveCount(0);
      await expect(page).toHaveURL(/workspace$/);
      await expect(box).toHaveValue('Do not lose this.');
    }
    // the browser's back button
    await page.goBack().catch(() => undefined);
    const afterBack = await page.getByRole('alertdialog').count();
    seen.push(`back button: ${afterBack} warning`);
    note('3e', 'warnings', seen);
    if (afterBack > 0) await page.getByRole('alertdialog').getByRole('button', { name: W.leaveStay }).click();
    await expect(page).toHaveURL(/workspace$/);
    await expect(box).toHaveValue('Do not lose this.');
    expect(afterBack, 'the back button warns once').toBe(1);
  });

  test('F5b: Reload with a slow server while a message is typed: the words never appear in the Disqualify box opened meanwhile', async ({ page }) => {
    const id = await fresh();
    await open(page, id);
    await page.getByRole('button', { name: W.ask }).click();
    const typed = 'The message typed for the requester, kept for them only.';
    await page.getByRole('textbox', { name: /^Your message to/ }).fill(typed);
    await post(`/api/submissions/${id}/routing/add`, 'bea-lin', { domains: ['data'], reason: 'A colleague.', expectedVersion: (await ws(id)).version });
    await page.getByRole('button', { name: /^Request more information$/ }).click();
    await expect(page.getByText(W.changed).first()).toBeVisible();
    // the server is slow to answer the re-read; meanwhile the coordinator opens another step
    await page.route((u) => /\/workspace$/.test(u.pathname) && u.pathname.startsWith('/api/'), async (route) => {
      await new Promise((r) => setTimeout(r, 1500));
      await route.fallback();
    });
    await page.evaluate(() => {
      const seen: string[] = [];
      (window as unknown as { __boxes: string[] }).__boxes = seen;
      setInterval(() => {
        for (const t of document.querySelectorAll('textarea')) seen.push(`${t.getAttribute('aria-label') ?? t.id}|${t.value}`);
      }, 50);
    });
    await page.getByRole('button', { name: /Reload|reload/ }).first().click();
    const disq = page.getByRole('button', { name: W.disqualify });
    const opened = await disq.click({ timeout: 2500 }).then(() => true, () => false);
    await page.waitForTimeout(3000);
    const samples = await page.evaluate(() => (window as unknown as { __boxes: string[] }).__boxes);
    const inDisqualify = await page.getByRole('textbox', { name: /^Why is it being disqualified/ }).evaluateAll((els) => els.map((e) => (e as HTMLTextAreaElement).value)).catch(() => []);
    const leaked = samples.filter((x) => /disqualified/i.test(x) && x.includes(typed));
    note('F5b', 'Disqualify opened during the slow Reload, values now, boxes seen with the words', { opened, inDisqualify, leaked: leaked.length, samples: samples.length });
    expect(leaked, 'the message must never appear in the Disqualify box').toEqual([]);
    expect(inDisqualify.some((v) => v.includes(typed))).toBe(false);
  });
});
