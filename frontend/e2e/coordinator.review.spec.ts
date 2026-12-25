// ARCH-all-screens S16: coordinator page checks, faults found by the independent review (docs/qa/QA-wave2.md). Words and helpers: support/coordinator.ts.
import { expect, test } from '@playwright/test';
import { SIZES, W, fresh, freshServer, hooks, inDomainReview, note, open, post, signIn, workPane, ws } from './support/coordinator.ts';
import { api, inWindow, rectOf, workList } from './support/queues.ts';
import { useReviewApi } from './support/domainReview.ts';

hooks('review');

// ══ faults found by the independent review (docs/qa/QA-wave2.md) that a browser shows best; each is written to fail while the fault is there ═
test.describe('QA-wave2 faults seen in the browser', () => {
  test.beforeAll(freshServer);

  test('F1: the sentence before "Remove Legal" names who reads the reason: the requester, who really reads it; the reviewer cannot open the request', async ({ page, browser }) => {
    const id = await inDomainReview(['security', 'legal']);
    await post(`/api/submissions/${id}/domains/legal/misroute-flags`, 'reviewer-legal', { reason: 'Not for Legal.' });
    const me = await api<{ name?: string; displayName?: string }>('/api/me', 'reviewer-legal');
    const reviewer = me.name ?? me.displayName ?? '';
    const requester = (await api<{ submitter?: { name: string }; submission?: { submitter?: { name: string } } }>(`/api/submissions/${id}`, 'bea-lin'));
    const requesterName = requester.submission?.submitter?.name ?? requester.submitter?.name ?? 'Jamie Doe';
    await open(page, id);
    await page.getByRole('button', { name: /^Remove Legal…/ }).click();
    const reason = 'Legal is right, it is not theirs.';
    await page.getByRole('textbox').last().fill(reason);
    const said = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
    const sentence = /Takes Legal off this request\..*?cannot\./.exec(said)?.[0] ?? '';
    note('F1', 'sentence, reviewer, requester', { sentence, reviewer, requesterName });
    expect(sentence, 'the sentence is there').not.toBe('');
    expect(sentence, 'it names the person who reads the reason: the requester').toContain(`${requesterName} can read your reason`);
    if (reviewer !== '') {
      expect(sentence, 'it names the reviewer as one who cannot').toContain(`${reviewer} cannot`);
      expect(sentence, 'the reviewer is not said to read it').not.toContain(`${reviewer} can read`);
    }
    await page.getByRole('button', { name: /^Remove Legal$/ }).click();
    await expect.poll(async () => (await ws(id)).routing.routedDomains).not.toContain('legal');
    // what is true: the requester reads it, the reviewer cannot open the request
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });
    await useReviewApi(ctx);
    const req = await ctx.newPage();
    await signIn(req, 'jamie-doe');
    await req.goto(`/submissions/${id}`);
    await expect(req.locator('main')).toBeVisible();
    // the request page's fold of the domains that were not needed (it was "Not involved" before S23)
    const notInvolved = req.getByText(/^Not needed/).first();
    await notInvolved.waitFor({ timeout: 6000 }).catch(() => undefined);
    await notInvolved.click({ timeout: 2000 }).catch(() => undefined);
    const readByRequester = await expect.poll(async () => (await req.locator('body').innerText()).includes(reason), { timeout: 6000 }).toBe(true).then(() => true, () => false);
    note('F1', 'the requester reads the reason on the request page', readByRequester);
    await ctx.close();
    const ctx2 = await browser.newContext({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });
    await useReviewApi(ctx2);
    const rev = await ctx2.newPage();
    await signIn(rev, 'reviewer-legal');
    await rev.goto(`/submissions/${id}/domains/legal`);
    const reviewerSees = (await rev.locator('body').innerText()).includes(reason);
    note('F1', 'the reviewer sees the reason', reviewerSees);
    await ctx2.close();
    expect(readByRequester, 'the requester reads the reason').toBe(true);
    expect(reviewerSees, 'the reviewer must not read the reason after the removal').toBe(false);
  });

  test('F2: a coordinator can take over a request a colleague has', async ({ page }) => {
    const id = await fresh();
    const v = (await ws(id)).version;
    await api(`/api/submissions/${id}/assignee`, 'ada-park', { method: 'PUT', body: { oid: 'local-oid-ada-park', name: 'Ada Park', expectedVersion: v } });
    await open(page, id, 'bea-lin');
    await expect(page.getByText(/Assigned to Ada Park/).first()).toBeVisible();
    let take = page.getByRole('button', { name: /Take over|Assign to me/ }).first();
    if (!(await take.count())) {
      await page.getByRole('button', { name: W.details }).click();
      take = page.getByRole('dialog').getByRole('button', { name: /Take over|Assign to me/ }).first();
    }
    await expect(take, 'a way to take it over, on the page or in Details').toBeVisible({ timeout: 3000 });
    await take.click();
    await expect.poll(async () => (await workList('bea-lin', true)).items.some((i) => i.id === id)).toBe(true);
  });

  for (const [name, size] of [['1440 with the pane scrolled', SIZES.desk], ['390', SIZES.phone]] as const) {
    test(`F3: a failed step says so in view, beside its button (${name})`, async ({ page, context }) => {
      const id = await fresh();
      await post(`/api/submissions/${id}/routing/add`, 'bea-lin', { domains: ['security', 'compliance', 'legal', 'architecture', 'data', 'applications', 'innovation', 'ai'], reason: 'Made up for the check.', expectedVersion: (await ws(id)).version });
      await open(page, id, 'bea-lin', size);
      await context.route(/\/transitions$/, (route) => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'INTERNAL', message: 'The server could not do this step.' } }) }));
      const button = page.getByRole('button', { name: W.sendToDomains });
      await button.scrollIntoViewIfNeeded();
      if (size === SIZES.desk) await workPane(page).evaluate((e) => e.scrollTo(0, e.scrollHeight));
      await button.click();
      // a server fault (500) is a lost answer since f8e107d: the page says it could not tell whether the step was done, in view, beside the button
      const failure = page.getByText(/could not tell whether it was done/i).first();
      await expect(failure).toBeAttached({ timeout: 5000 });
      const f = await rectOf(failure);
      const b = await rectOf(button);
      note('F3', `${name}: failure box, button box`, { f: [Math.round(f.top), Math.round(f.bottom)], b: [Math.round(b.top), Math.round(b.bottom)], window: size[1] });
      expect(inWindow(f, size), 'the failure is in view without scrolling').toBe(true);
      expect(Math.abs(f.top - b.bottom) < 200 || Math.abs(b.top - f.bottom) < 200, 'it is beside the button').toBe(true);
    });
  }

  test('F5: a typed message is still there after the step says the request changed and Reload is pressed (long text, nothing lost)', async ({ page }) => {
    const id = await fresh();
    await open(page, id);
    await page.getByRole('button', { name: W.ask }).click();
    const long = Array.from({ length: 12 }, (_, i) => `Line ${i + 1} of a long message that took time to write.`).join('\n');
    const box = page.getByRole('textbox', { name: /^Your message to/ });
    await box.fill(long);
    await post(`/api/submissions/${id}/routing/add`, 'bea-lin', { domains: ['data'], reason: 'A colleague.', expectedVersion: (await ws(id)).version });
    await page.getByRole('button', { name: /^Request more information$/ }).click();
    await expect(page.getByText(W.changed).first()).toBeVisible();
    const reloads = page.getByRole('button', { name: /Reload|reload/ });
    note('F5', 'Reload controls shown', await reloads.count());
    await reloads.first().click();
    await page.waitForTimeout(1000);
    const left = await page.getByRole('textbox', { name: /^Your message to/ }).count();
    const value = left ? await page.getByRole('textbox', { name: /^Your message to/ }).inputValue() : '';
    note('F5', 'the message after Reload', { open: left, same: value === long });
    expect(value, 'the long message is still in the box after Reload').toBe(long);
  });

  test('F6a: a reason typed for an IT domain survives pressing the same domain again (off and on)', async ({ page }) => {
    const id = await fresh();
    await open(page, id);
    await page.getByRole('button', { name: W.chip('Security') }).click();
    const box = page.getByRole('textbox', { name: W.reasonBox });
    await box.fill('A reason that took a minute.');
    await page.getByRole('button', { name: W.chip('Security') }).click();
    await page.getByRole('button', { name: W.chip('Security') }).click();
    const warned = await page.getByRole('alertdialog').count();
    const kept = (await box.count()) ? await box.inputValue() : '';
    note('F6a', 'after off and on: warned, reason kept', { warned, kept });
    expect(warned > 0 || kept === 'A reason that took a minute.', 'the reason is kept, or the page warns before dropping it').toBe(true);
  });

  test('F6b: a reason typed in Details, "Back to the intake coordinator…", is not lost by Close without a warning', async ({ page }) => {
    const id = await inDomainReview(['security']);
    await open(page, id);
    await page.getByRole('button', { name: W.details }).click();
    await page.getByRole('button', { name: W.backToCoordinator }).click();
    const box = page.getByRole('dialog').getByRole('textbox').last();
    await box.fill('A reason typed in Details.');
    await page.getByRole('dialog').getByRole('button', { name: /^Close$/ }).click();
    await page.waitForTimeout(700);
    const warned = await page.getByRole('alertdialog').count();
    let kept = false;
    const stillOpen = await page.getByRole('dialog').count();
    if (warned) await page.getByRole('alertdialog').getByRole('button', { name: W.leaveStay }).click();
    else if (stillOpen) {
      // Details stays open and says what it keeps: the words are still in its box
      kept = (await page.getByRole('dialog').getByRole('textbox').last().inputValue()) === 'A reason typed in Details.';
    } else {
      await page.getByRole('button', { name: W.details }).click();
      const again = page.getByRole('dialog').getByRole('textbox').last();
      kept = (await again.count()) > 0 && (await again.inputValue()) === 'A reason typed in Details.';
    }
    note('F6b', 'warned, details still open, kept', { warned, stillOpen, kept });
    expect(warned > 0 || kept, 'the page warns, or the reason is still there when Details is opened again').toBe(true);
  });

  test('F12: two quick presses of the send button make one request, and no other step can be opened meanwhile', async ({ page, context }) => {
    const id = await fresh();
    await post(`/api/submissions/${id}/routing/add`, 'bea-lin', { domains: ['security'], reason: 'Made up.', expectedVersion: (await ws(id)).version });
    await open(page, id);
    let sent = 0;
    await context.route(/\/transitions$/, async (route) => {
      sent++;
      await new Promise((r) => setTimeout(r, 1200));
      await route.fallback();
    });
    const button = page.getByRole('button', { name: W.sendToDomains });
    await button.click({ noWaitAfter: true });
    await button.click({ noWaitAfter: true, force: true, timeout: 1500 }).catch(() => undefined);
    const busy = (await button.getAttribute('aria-busy')) === 'true' || (await button.getAttribute('aria-disabled')) === 'true' || (await button.isDisabled());
    const disq = page.getByRole('button', { name: W.disqualify });
    const disqOpenable = (await disq.count()) > 0 && !(await disq.isDisabled()) && (await disq.getAttribute('aria-disabled')) !== 'true';
    await page.waitForTimeout(2500);
    note('F12', 'requests sent, button busy, other step openable meanwhile', { sent, busy, disqOpenable });
    expect(sent, 'one request').toBe(1);
    expect(busy, 'the button shows it is busy').toBe(true);
    expect(disqOpenable, 'another step cannot be opened while it is sent').toBe(false);
  });
});

// ══ the decision of a decided request stands in one line ═══════════════════════════════════════════════════════════════════════════
test.describe('a decided request', () => {
  test.beforeAll(freshServer);

  test('the decision stands in one line, from what the server holds, at the top of the work pane', async ({ page }) => {
    const mine = await api<{ items: { id: string; reference?: string }[] }>('/api/submissions', 'sam-ortiz');
    const id = mine.items.find((i) => i.reference === 'ITR-2026-0004')!.id;
    const answers = (await api<{ submission: { answers: Record<string, string> } }>(`/api/submissions/${id}`, 'bea-lin')).submission.answers;
    const word = (v: string): string => v.charAt(0).toUpperCase() + v.slice(1);
    const want = `Decision: ${word(answers['gov.decision']!)}, by ${answers['gov.body']!.toUpperCase()}.`;
    await open(page, id);
    const line = workPane(page).getByText(want, { exact: true });
    await expect(line, `the line "${want}" is on the page`).toHaveCount(1);
    const r = await rectOf(line);
    const pane = await rectOf(workPane(page));
    note('decided', 'the line, its box, the pane top', { want, top: Math.round(r.top), height: Math.round(r.bottom - r.top), paneTop: Math.round(pane.top) });
    expect(r.bottom - r.top, 'one line high').toBeLessThan(34);
    expect(r.top - pane.top, 'at the top of the pane').toBeLessThan(60);
  });
});
