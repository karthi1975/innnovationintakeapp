// ARCH-all-screens S16: coordinator page checks, every function, done and read back from the server. Words and helpers: support/coordinator.ts.
import { expect, test } from '@playwright/test';
import { W, foot, footText, fresh, freshServer, history, hooks, idOf, inDomainReview, note, open, post, workPane, ws } from './support/coordinator.ts';
import { api, workList } from './support/queues.ts';

hooks('steps');

// ══ check 2: every function can be reached and DONE; the stored result is what the sentence said ═══════════════════════════════════════
test.describe('check 2: every function, done, then read from the server', () => {
  test.beforeAll(freshServer);

  test('2a: assign to me is one request and is stored', async ({ page }) => {
    const id = await fresh();
    await open(page, id);
    let puts = 0;
    page.on('request', (r) => {
      if (r.method() !== 'GET' && r.url().includes('/assignee')) puts++;
    });
    await page.getByRole('button', { name: W.assign }).click();
    await expect(page.getByText(/Assigned to you/).first()).toBeVisible();
    expect(puts).toBe(1);
    const item = (await workList()).items.find((i) => i.id === id)!;
    expect(item.assignedToMe).toBe(true);
  });

  test('2b: add two domains with ONE reason: the sentence, one request, and the stored reasons', async ({ page }) => {
    const id = await fresh();
    await open(page, id);
    const sent: string[] = [];
    page.on('request', (r) => {
      if (r.method() === 'POST' && r.url().includes('/routing/')) sent.push(r.postData() ?? '');
    });
    await page.getByRole('button', { name: W.chip('Security') }).click();
    await page.getByRole('button', { name: W.chip('Compliance') }).click();
    await page.getByRole('textbox', { name: /Why should .* review it\?/ }).fill('Both hold staff data.');
    const sentence = await workPane(page).getByText(/^Adds Security and Compliance\./).innerText();
    await page.getByRole('button', { name: /^Add 2 IT domains$/ }).click();
    await expect(page.getByText(/Added Security and Compliance\./).first()).toBeVisible();
    note('2b', 'sentence before, requests sent', { sentence, requests: sent.length });
    expect(sent).toHaveLength(1);
    const body = JSON.parse(sent[0]!) as { domains: string[]; reason: string };
    expect(body.domains.sort()).toEqual(['compliance', 'security']);
    const w = await ws(id);
    const extra = w.routing.routedDomains.filter((d) => d !== 'security' && d !== 'compliance');
    note('2b', 'domains stored beyond the two chosen', { extra, said: sentence, rows: w.routing.rows.filter((r) => extra.includes(r.domain)).map((r) => `${r.domain}: ${r.reason}`) });
    expect(w.routing.routedDomains).toEqual(expect.arrayContaining(['compliance', 'security']));
    const label = (d: string): string => w.routing.rows.find((r) => r.domain === d)!.label ?? d;
    for (const d of extra) expect(sentence, `${d} is stored, so the sentence names who joins`).toContain(`${label(d)} joins too`);
    for (const d of ['security', 'compliance']) expect(w.routing.rows.find((r) => r.domain === d)!.override?.reason).toBe('Both hold staff data.');
    expect(sentence).toMatch(/Security and Compliance/);
    expect(sentence).toMatch(/Nobody is told until you send it/);
    expect((await history(id)).filter((h) => h.action === 'routingOverride' || /routing/i.test(h.action)).length).toBeGreaterThan(0);
  });

  test('2c: send to domain review says who and records it', async ({ page }) => {
    const id = await fresh();
    await post(`/api/submissions/${id}/routing/add`, 'bea-lin', { domains: ['security'], reason: 'Made up.', expectedVersion: (await ws(id)).version });
    await open(page, id);
    const said = await footText(page);
    expect(said).toContain('Sends it to Security today.');
    await page.getByRole('button', { name: W.sendToDomains }).click();
    await expect(page.getByText('Send to domain review: done.').first()).toBeVisible();
    expect((await ws(id)).stage).toBe('domainReview');
    expect((await history(id)).some((h) => h.toStage === 'domainReview')).toBe(true);
    // the sentence beside the new step is true: it waits for Security
    expect(await footText(page)).toContain('Waiting for Security');
  });

  test('2d: request more information, with the message stored as typed', async ({ page }) => {
    const id = await fresh();
    await open(page, id);
    await page.getByRole('button', { name: W.ask }).click();
    const box = page.getByRole('textbox', { name: /^Your message to/ });
    await box.fill('Please say who will run it.');
    const sentence = await page.locator('main').getByText(/reads your message; the request waits for the reply\./).first().innerText();
    await page.getByRole('button', { name: /^Request more information$/ }).click();
    await expect(page.getByText(/Request more information: done\./).first()).toBeVisible();
    const w = await ws(id);
    note('2d', 'stage after, sentence', { stage: w.stage, sentence });
    expect(w.stage).not.toBe('triage');
    const h = (await history(id)).find((x) => x.reason === 'Please say who will run it.');
    expect(h, 'the history holds the message as typed').toBeDefined();
  });

  test('2e: disqualify, with the reason stored as typed and the sentence true', async ({ page }) => {
    const id = await fresh();
    await open(page, id);
    await page.getByRole('button', { name: W.disqualify }).click();
    await page.getByRole('textbox', { name: /^Why is it being disqualified/ }).fill('Out of scope for the intake.');
    const sentence = await page.locator('main').getByText(/^Ends the request\./).first().innerText();
    await page.getByRole('button', { name: /^Disqualify$/ }).click();
    await expect(page.getByText(/Disqualify: done\./).first()).toBeVisible();
    const w = await ws(id);
    note('2e', 'stage after, sentence', { stage: w.stage, sentence });
    note('2e', 'history actions', (await history(id)).map((h) => `${h.action}:${h.actor?.name}`));
    note('2e', 'undo from the server', JSON.stringify(w.undo));
    expect(w.stage).toMatch(/disqual|closed|decided/i);
    expect((await history(id)).some((x) => x.reason === 'Out of scope for the intake.')).toBe(true);
    expect(sentence).toMatch(/You can undo this( until something else happens)?\./);
    // the sentence is true: the foot offers Undo, and the server agrees
    await expect(page.getByRole('button', { name: W.undoOpen })).toBeVisible();
    expect((await ws(id)).undo?.available, 'the server says it can be undone').toBe(true);
  });

  test('2f: undo the last step, with a reason: the request is back in triage and the reason is stored', async ({ page }) => {
    const id = await fresh();
    await open(page, id);
    await page.getByRole('button', { name: W.disqualify }).click();
    await page.getByRole('textbox', { name: /^Why is it being disqualified/ }).fill('Out of scope.');
    await page.getByRole('button', { name: /^Disqualify$/ }).click();
    await expect(page.getByText(/Disqualify: done\./).first()).toBeVisible();
    await page.getByRole('button', { name: W.undoOpen }).click();
    await page.getByRole('textbox', { name: /^Why are you undoing it/ }).fill('It was in scope after all.');
    const sentence = await page.locator('main').getByText(/^Puts the request back\./).first().innerText();
    await page.getByRole('button', { name: /^Undo / }).last().click();
    await expect.poll(async () => (await ws(id)).stage).toBe('triage');
    expect((await history(id)).some((x) => x.reason === 'It was in scope after all.')).toBe(true);
    note('2f', 'sentence', sentence);
  });

  test('2g: back to the intake coordinator from domain review (Other actions), with a reason', async ({ page }) => {
    const id = await inDomainReview(['security']);
    await open(page, id);
    await page.getByRole('button', { name: W.details }).click();
    await page.getByRole('button', { name: W.backToCoordinator }).click();
    await page.getByRole('textbox', { name: /reason/i }).fill('Security is not needed after all.');
    await page.getByRole('button', { name: /^Back to the intake coordinator$/ }).click();
    await expect.poll(async () => (await ws(id)).stage).toBe('triage');
    expect((await history(id)).some((x) => x.reason === 'Security is not needed after all.')).toBe(true);
  });

  test('2h: the IT domain needs fold: waive one, with the reason stored', async ({ page }) => {
    const id = await idOf('ITR-2026-0002');
    await open(page, id);
    await page.getByText(W.doorsFold).first().click();
    await page.getByText(W.workOn('Security')).click();
    await page.getByRole('button', { name: W.waive }).first().click();
    await page.getByRole('textbox').last().fill('Not needed here.');
    await page.getByRole('button', { name: /^Waive Security questions for ITR-2026-0002/ }).click();
    await expect.poll(async () => JSON.stringify(await api(`/api/submissions/${id}/doors`, 'bea-lin'))).toContain('Not needed here.');
  });

  test('2i: a misroute flag: remove the domain with a reason (stored), and keep another with a reason', async ({ page }) => {
    const id = await inDomainReview(['security', 'legal']);
    await post(`/api/submissions/${id}/domains/security/misroute-flags`, 'reviewer-security', { reason: 'Not for Security.' });
    await post(`/api/submissions/${id}/domains/legal/misroute-flags`, 'reviewer-legal', { reason: 'Not for Legal.' });
    await open(page, id);
    await expect(page.getByText(W.flagSays('Security')).first()).toBeVisible();
    await page.getByRole('button', { name: /^Remove Security…/ }).click();
    await page.getByRole('textbox').last().fill('Security is right that it is not theirs.');
    await page.getByRole('button', { name: /^Remove Security$/ }).click();
    await expect.poll(async () => (await ws(id)).routing.routedDomains).not.toContain('security');
    await page.getByRole('button', { name: /^Keep Legal…/ }).click();
    await page.getByRole('textbox').last().fill('Legal must still read the terms.');
    await page.getByRole('button', { name: /^Keep Legal$/ }).click();
    await expect.poll(async () => JSON.stringify((await ws(id)).misrouteFlags)).not.toContain('open');
    expect((await ws(id)).routing.routedDomains).toContain('legal');
  });

  test('2j: a kept check: Keep No is one press, says what it did, and the check is closed on the server', async ({ page }) => {
    const id = await fresh(true);
    await open(page, id);
    const sent: string[] = [];
    page.on('request', (r) => {
      if (r.method() !== 'GET') sent.push(`${r.method()} ${new URL(r.url()).pathname}`);
    });
    const checks = async (): Promise<{ questionId: string; dismissedAt?: string }[]> =>
      ((await api<{ submission: { routing?: { checkKept?: { questionId: string; dismissedAt?: string }[] } } }>(`/api/submissions/${id}`, 'bea-lin')).submission.routing?.checkKept ?? []);
    const before = await checks();
    expect(before.length).toBeGreaterThan(0);
    await page.getByRole('button', { name: W.keepNo }).first().click();
    await expect(page.getByText(/Kept No\. The IT domains did not change\./).first()).toBeVisible();
    const after = await checks();
    note('2j', 'requests sent, checks before and after', { sent, before, after });
    expect(sent.filter((x) => x.includes('/kept-checks/')).length).toBe(1);
    expect(after.filter((c) => c.dismissedAt !== undefined).length).toBe(1);
    expect((await ws(id)).routing.routedDomains).toEqual([]);
  });

  test('2k: the corner holds Sign-offs and governance, Export to PDF; the admin has Move to another version', async ({ page }) => {
    const id = await idOf('ITR-2026-0001');
    await open(page, id, 'ada-park');
    await page.getByRole('button', { name: W.details }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('link', { name: W.governanceLink })).toBeVisible();
    await expect(dialog.getByRole('button', { name: W.exportPdf })).toBeVisible();
    await expect(dialog.getByRole('button', { name: W.moveVersion })).toBeVisible();
    await page.keyboard.press('Escape');
    await open(page, id, 'bea-lin');
    await page.getByRole('button', { name: W.details }).click();
    await expect(page.getByRole('dialog').getByRole('button', { name: W.moveVersion })).toHaveCount(0);
  });

  test('2l: governance: the body is chosen in the foot and what is sent is what the sentence said', async ({ page }) => {
    await freshServer();
    const id = await idOf('ITR-2026-0003');
    await open(page, id);
    const sentBodies: string[] = [];
    page.on('request', (r) => {
      if (r.method() === 'POST' && r.url().includes('/transitions')) sentBodies.push(r.postData() ?? '');
    });
    expect(await footText(page)).toContain('First, choose which body decides.');
    await foot(page).getByRole('radio', { name: 'EAC' }).check();
    await page.getByRole('button', { name: W.sendToGovernance }).click();
    await expect.poll(async () => (await ws(id)).stage).toBe('governance');
    expect(sentBodies).toHaveLength(1);
    expect(JSON.parse(sentBodies[0]!)).toMatchObject({ transitionId: 'toGovernance', governanceBodyId: 'eac' });
  });

  test('2m: in governance the strong step is the link to the decision', async ({ page }) => {
    const id = await idOf('ITR-2026-0006');
    await open(page, id);
    await page.getByRole('link', { name: W.record }).click();
    await expect(page).toHaveURL(/\/governance/);
  });
});
