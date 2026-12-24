// ARCH-all-screens S16: coordinator page checks, second review (docs/qa/QA-wave2.md G1 to G5): an open step is never given up silently, every
// button offered is accepted by the server, and typed words come back. Each is written to be red while its fault is there.
// Words and helpers: support/coordinator.ts.
import { expect, test, type Page } from '@playwright/test';
import { W, fresh, freshServer, history, hooks, inDomainReview, note, open, post, redButtons, ws } from './support/coordinator.ts';
import { api } from './support/queues.ts';

hooks('words');

const FAILED = /Routing can only be changed|That did not work|It was not done|could not|Unavailable/i;
const failureWords = async (page: Page): Promise<string> => ((await page.locator('main, [role="dialog"]').allInnerTexts()).join(' ').match(FAILED)?.[0] ?? '');
/** A colleague changes the request (the version moves on) without the page under test. */
const colleagueChanges = async (id: string): Promise<void> => {
  await api(`/api/submissions/${id}/assignee`, 'ada-park', { method: 'PUT', body: { oid: 'local-oid-ada-park', name: 'Ada Park', expectedVersion: (await ws(id)).version } });
};

test.describe('QA-wave2, second review: G1 to G5', () => {
  test.beforeAll(freshServer);

  test('G1: with a removal open and typed, "Send to domain review" sends nothing, asks to send or cancel first, and the words stay', async ({ page }) => {
    const id = await fresh();
    await post(`/api/submissions/${id}/routing/add`, 'bea-lin', { domains: ['security'], reason: 'Made up.', expectedVersion: (await ws(id)).version });
    await open(page, id);
    const sent: string[] = [];
    page.on('request', (r) => {
      if (r.method() !== 'GET' && r.url().includes('/transitions')) sent.push(r.postData() ?? '');
    });
    await page.getByRole('button', { name: /^Remove Security…/ }).click();
    const box = page.getByRole('textbox').last();
    await box.fill('Security is not needed here.');
    await page.getByRole('button', { name: W.sendToDomains }).click({ force: true });
    await page.waitForTimeout(1200);
    const said = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
    note('G1', 'requests sent, stage, words kept, says send or cancel', { sent: sent.length, stage: (await ws(id)).stage, kept: await box.inputValue({ timeout: 1000 }).catch(() => null), says: /send or cancel/i.test(said) });
    expect(sent, 'nothing is sent while a step is open').toEqual([]);
    expect((await ws(id)).stage).toBe('triage');
    await expect(box).toHaveValue('Security is not needed here.', { timeout: 2000 });
    expect(said).toMatch(/send or cancel/i);
  });

  test('G2: in domain review every button the page offers for a removed IT domain is accepted by the server', async ({ page }) => {
    const id = await fresh();
    await post(`/api/submissions/${id}/routing/add`, 'bea-lin', { domains: ['security', 'applications'], reason: 'Made up.', expectedVersion: (await ws(id)).version });
    await open(page, id);
    await page.getByRole('button', { name: /^Remove Applications/ }).first().click();
    await page.getByRole('textbox').last().fill('Not an application.');
    await page.getByRole('button', { name: /^Remove Applications/ }).last().click();
    await expect.poll(async () => (await ws(id)).routing.routedDomains).not.toContain('applications');
    await page.getByRole('button', { name: W.sendToDomains }).click();
    await expect.poll(async () => (await ws(id)).stage).toBe('domainReview');
    await page.reload();
    await expect(page.locator(W.foot)).toBeVisible();
    // every button that puts the domain back, as the page offers it now
    const offers = page.getByRole('button', { name: /^(Take back|Back to the rule|Applications \/ Portfolio$)/ });
    const n = await offers.count();
    const names = await offers.evaluateAll((els) => els.map((e) => (e.textContent ?? '').trim()));
    note('G2', 'buttons offered to put the removed domain back', names);
    expect(n, 'the page offers a way to put the domain back').toBeGreaterThan(0);
    const wrong: string[] = [];
    for (let i = 0; i < n; i++) {
      const b = page.getByRole('button', { name: /^(Take back|Back to the rule|Applications \/ Portfolio$)/ }).nth(i);
      if ((await b.count()) === 0) continue;
      const label = ((await b.textContent()) ?? '').trim();
      await b.click();
      await page.getByRole('textbox').last().fill('Put back after all.').catch(() => undefined);
      await page.getByRole('button', { name: /^(Take back|Back to the rule|Applications \/ Portfolio$)(?!.*…)|^Add Applications/ }).last().click({ timeout: 3000 }).catch(() => undefined);
      await page.waitForTimeout(1200);
      const failed = await failureWords(page);
      const routed = (await ws(id)).routing.routedDomains.includes('applications');
      note('G2', `pressed "${label}"`, { failed, routedAfter: routed });
      if (failed !== '' || !routed) wrong.push(`"${label}": ${failed || 'nothing happened'} (routed: ${routed})`);
      if (routed) break;
    }
    expect(wrong, wrong.join('\n')).toEqual([]);
  });

  test('G3: a step in Details that fails because of a colleague has a way on that keeps the words (Reload in the box, or Close allowed)', async ({ page }) => {
    const id = await inDomainReview(['security']);
    await open(page, id);
    await page.getByRole('button', { name: W.details }).click();
    await page.getByRole('button', { name: W.backToCoordinator }).click();
    const reason = 'Security is not needed after all, typed with care.';
    await page.getByRole('dialog').getByRole('textbox').last().fill(reason);
    await colleagueChanges(id);
    await page.getByRole('dialog').getByRole('button', { name: /^Back to the intake coordinator$/ }).click();
    await expect(page.getByText(W.changed).first()).toBeVisible();
    // a way on that is reachable (not behind the box) and keeps the words
    // Details is open and modal: the Reload behind it is out of reach by design; the one in the box is the way on
    const scope = (await page.getByRole('dialog').count()) > 0 ? page.getByRole('dialog') : page;
    const reload = scope.getByRole('button', { name: /Reload/ }).first();
    const reached = await reload.click({ timeout: 3000 }).then(() => true, () => false);
    note('G3', 'Reload reachable', reached);
    expect(reached, 'Reload can be pressed').toBe(true);
    await page.waitForTimeout(1000);
    const texts = await page.getByRole('textbox').evaluateAll((els) => els.map((e) => (e as HTMLTextAreaElement).value));
    // getByRole only finds what the accessibility tree offers: a dialog found this way is not aria-hidden
    const reachable = await page.getByRole('dialog').count();
    const state = await page.evaluate(() => {
      const d = document.querySelector('[role="dialog"]');
      const a = document.activeElement;
      return { dialog: d !== null, hiddenAncestor: d?.closest('[aria-hidden="true"], [inert]') !== null && d !== null, focusInside: d !== null && a !== null && d.contains(a), focus: (a?.tagName ?? '') + ' ' + (a?.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40) };
    });
    note('G3', 'after Reload: dialogs reachable by role, state, boxes', { reachable, state, boxes: texts });
    expect(reachable, 'the new Details box is in the accessibility tree (not aria-hidden)').toBeGreaterThan(0);
    expect(state.hiddenAncestor, 'no aria-hidden or inert ancestor').toBe(false);
    expect(state.focusInside, `focus is inside the box (focus is on: ${state.focus})`).toBe(true);
    expect(texts.some((t) => t === reason), `the page says "What you typed in the open step comes back with it", the words are back in a box (boxes: ${JSON.stringify(texts)})`).toBe(true);
    // and the step can be sent with them
    await page.getByRole('dialog').getByRole('button', { name: /^Back to the intake coordinator$/ }).click({ timeout: 4000 });
    await expect.poll(async () => (await ws(id)).stage, { timeout: 8000 }).toBe('triage');
    expect(await failureWords(page), 'no failure is shown').toBe('');
    const sent = (await history(id)).filter((h) => h.toStage === 'triage').at(-1); // the last move to triage: the first is the requester's own send
    expect(sent?.reason, 'the words went with the step').toBe(reason);
  });

  test('G4a: a message typed in "Request more information…" is back after the page says the request changed and Reload is pressed', async ({ page }) => {
    const id = await fresh();
    await open(page, id);
    await page.getByRole('button', { name: W.ask }).click();
    const message = 'A message for the requester, typed with care.';
    await page.getByRole('textbox', { name: /^Your message to/ }).fill(message);
    await colleagueChanges(id);
    await page.getByRole('button', { name: W.assign }).click({ timeout: 3000 }).catch(() => undefined);
    await page.waitForTimeout(800);
    await page.getByRole('button', { name: /Reload/ }).first().click({ timeout: 3000 }).catch(() => undefined);
    await page.waitForTimeout(1000);
    const texts = await page.getByRole('textbox').evaluateAll((els) => els.map((e) => (e as HTMLTextAreaElement).value));
    note('G4a', 'boxes after Reload', texts);
    expect(texts.some((t) => t === message), 'the message is back').toBe(true);
  });

  for (const slow of [false, true]) {
    test(`G4${slow ? 'c' : 'b'}: words added after the step failed are kept by Reload${slow ? ', also when the re-read is slow' : ''}`, async ({ page }) => {
      const id = await fresh();
      await open(page, id);
      await page.getByRole('button', { name: W.ask }).click();
      const box = page.getByRole('textbox', { name: /^Your message to/ });
      await box.fill('First words.');
      await colleagueChanges(id);
      await page.getByRole('button', { name: /^Request more information$/ }).click();
      await expect(page.getByText(W.changed).first()).toBeVisible();
      await box.fill('First words. And words added after the failure.');
      if (slow) {
        await page.route((u) => /\/workspace$/.test(u.pathname) && u.pathname.startsWith('/api/'), async (route) => {
          await new Promise((r) => setTimeout(r, 1500));
          await route.fallback();
        });
      }
      await page.getByRole('button', { name: /Reload/ }).first().click();
      if (slow) await page.getByRole('textbox').last().pressSequentially(' Typed while loading.').catch(() => undefined);
      await page.waitForTimeout(slow ? 3000 : 1200);
      const texts = await page.getByRole('textbox').evaluateAll((els) => els.map((e) => (e as HTMLTextAreaElement).value));
      note(slow ? 'G4c' : 'G4b', 'boxes after Reload', texts);
      const want = slow ? 'First words. And words added after the failure. Typed while loading.' : 'First words. And words added after the failure.';
      expect(texts.some((t) => t.includes('And words added after the failure.')), `the later words are kept (boxes: ${JSON.stringify(texts)})`).toBe(true);
      if (slow) expect(texts.some((t) => t === want), 'words typed while it loads are kept too').toBe(true);
    });
  }

  test('G5: a reason typed for one IT domain is not carried to another', async ({ page }) => {
    const id = await fresh();
    await open(page, id);
    await page.getByRole('button', { name: W.chip('Legal') }).click();
    await page.getByRole('textbox', { name: W.reasonBox }).fill('Legal reads the terms.');
    await page.getByRole('button', { name: W.chip('Data') }).click();
    await page.getByRole('button', { name: W.chip('Legal') }).click();
    const box = page.getByRole('textbox', { name: /Why should .* review it\?/ });
    const label = await box.getAttribute('aria-label').catch(() => null);
    const value = await box.inputValue();
    note('G5', 'box, its value', { label, value, said: (await page.locator('main').innerText()).match(/Why should [^?]*\?/)?.[0] });
    expect(value, 'the reason typed for Legal is not in the box that asks about Data').not.toBe('Legal reads the terms.');
  });

  test('G5b: words whose step is closed stand in one quiet line, to open or delete', async ({ page }) => {
    const id = await fresh();
    await open(page, id);
    await page.getByRole('button', { name: W.chip('Legal') }).click();
    await page.getByRole('textbox', { name: W.reasonBox }).fill('Legal reads the terms.');
    await page.getByRole('button', { name: W.chip('Legal') }).click(); // the step is closed again: the words are left behind
    const quiet = page.getByText('Your reason for adding Legal is not sent.');
    await expect(quiet, 'one quiet line says the words are not sent').toHaveCount(1);
    const open1 = page.getByRole('button', { name: 'Open it' });
    const del = page.getByRole('button', { name: 'Delete it' });
    note('G5b', 'line, open it, delete it', [await quiet.count(), await open1.count(), await del.count()]);
    await expect(open1).toHaveCount(1);
    await expect(del).toHaveCount(1);
    expect(await redButtons(page), 'the quiet line adds no red button').toHaveLength(0);
    await open1.click();
    await expect(page.getByRole('textbox', { name: /Why should Legal review it\?/ })).toHaveValue('Legal reads the terms.');
    await page.getByRole('button', { name: W.chip('Legal') }).click(); // closed again
    await page.getByRole('button', { name: 'Delete it' }).click();
    await expect(page.getByText('Your reason for adding Legal is not sent.')).toHaveCount(0);
    await page.getByRole('button', { name: W.chip('Legal') }).click();
    await expect(page.getByRole('textbox', { name: /Why should Legal review it\?/ })).toHaveValue('');
  });
});
