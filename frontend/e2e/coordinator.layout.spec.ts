// ARCH-all-screens S16: coordinator page checks, room, access and console. Words and helpers: support/coordinator.ts.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { SIZES, W, foot, fresh, freshServer, hooks, idOf, inDomainReview, leftPane, note, open, post, signIn, ws } from './support/coordinator.ts';
import { inWindow, rectOf, widthFacts, workList, type Who } from './support/queues.ts';

hooks('layout');

// ══ check 1: few actions, the step button in view, axe, no sideways scroll ═════════════════════════════════════════════════════════════
test.describe('check 1: few actions and room', () => {
  test.beforeAll(freshServer);

  test('1a: add an IT domain in 3 actions, and what is stored is what was typed', async ({ page }) => {
    const id = await fresh();
    await open(page, id);
    let actions = 0;
    await page.getByRole('button', { name: W.chip('Security') }).click();
    actions++;
    await page.getByRole('textbox', { name: W.reasonBox }).fill('Holds staff data.');
    actions++;
    await page.getByRole('button', { name: /^Add Security$/ }).click();
    actions++;
    await expect(page.getByText('Added Security.').first()).toBeVisible();
    note('1a', 'actions to add one domain', actions);
    const w = await ws(id);
    expect(w.routing.routedDomains).toContain('security');
    expect(w.routing.rows.find((r) => r.domain === 'security')!.override?.reason).toBe('Holds staff data.');
    expect(actions).toBe(3);
  });

  test('1b: settle a kept check and add the domain in 3 actions', async ({ page }) => {
    const id = await fresh(true);
    await open(page, id);
    let actions = 0;
    await page.getByRole('button', { name: W.addLegal }).click();
    actions++;
    await page.getByRole('textbox').filter({ hasNot: page.locator('[disabled]') }).last().fill('The text names new terms of use.');
    actions++;
    await page.getByRole('button', { name: /^Add Legal$/ }).click();
    actions++;
    await expect(page.getByText(/Added Legal\./).first()).toBeVisible();
    note('1b', 'actions to settle one kept check by adding', actions);
    const w = await ws(id);
    expect(w.routing.routedDomains).toContain('legal');
    expect(actions).toBe(3);
  });

  test('1c: the step button is in view at 1366 x 768 with no scroll, at every stage and with a reason open', async ({ page }) => {
    const states: [string, string, string | RegExp][] = [
      ['triage', await fresh(), W.sendToDomains],
      ['triage with kept checks', await fresh(true), W.sendToDomains],
      ['domain review', await idOf('ITR-2026-0001'), W.sendToGovernance],
      ['choose the body', await idOf('ITR-2026-0003'), W.sendToGovernance],
      ['governance', await idOf('ITR-2026-0006'), W.record],
    ];
    const bad: string[] = [];
    for (const [name, id, button] of states) {
      await open(page, id);
      const el = page.getByRole(name === 'governance' ? 'link' : 'button', { name: button }).first();
      await expect(el).toBeVisible();
      const r = await rectOf(el);
      const scrolled = await page.evaluate(() => window.scrollY + document.documentElement.scrollTop);
      note('1c', `${name}: step button box`, { top: Math.round(r.top), bottom: Math.round(r.bottom), scrolled });
      if (!inWindow(r, SIZES.laptop) || scrolled !== 0) bad.push(`${name}: ${JSON.stringify(r)} scrolled ${scrolled}`);
    }
    // with the longest thing open at the foot (a reason step)
    await open(page, await fresh(true));
    await page.getByRole('button', { name: W.ask }).click();
    await page.getByRole('textbox').last().fill('Six\nlines\nof\ntext\nin\nthe box.');
    const r2 = await rectOf(page.getByRole('button', { name: /^Request more information$/ }));
    note('1c', 'request-more-information open (six lines): its confirm button box', { top: Math.round(r2.top), bottom: Math.round(r2.bottom) });
    if (!inWindow(r2, SIZES.laptop)) bad.push(`with a reason open: ${JSON.stringify(r2)}`);
    expect(bad, bad.join('\n')).toEqual([]);
  });

  for (const [name, size] of [['390', SIZES.phone], ['768', SIZES.tablet], ['1440', SIZES.desk]] as const) {
    test(`1d: no axe failure at ${name}`, async ({ page }) => {
      const ids: [string, string][] = [
        ['triage', await fresh()],
        ['kept check', await fresh(true)],
        ['domain review', await idOf('ITR-2026-0001')],
        ['governance', await idOf('ITR-2026-0006')],
      ];
      const failures: string[] = [];
      for (const [what, id] of ids) {
        await open(page, id, 'bea-lin', size);
        for (const state of what === 'kept check' ? ['plain', 'reason open'] : ['plain']) {
          if (state === 'reason open') await page.getByRole('button', { name: W.ask }).click();
          const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
          note('1d', `${name} ${what} ${state}`, { violations: res.violations.map((v) => `${v.id}:${v.nodes.length}`), incomplete: res.incomplete.length });
          for (const v of res.violations) failures.push(`${name} ${what} ${state}: ${v.id} (${v.nodes.length}) ${v.nodes[0]?.target.join(' ')}`);
        }
      }
      expect(failures, failures.join('\n')).toEqual([]);
    });
  }

  test('1e: no sideways scroll at 320', async ({ page }) => {
    const bad: string[] = [];
    for (const [what, id] of [['triage', await fresh()], ['kept check', await fresh(true)], ['domain review', await idOf('ITR-2026-0001')], ['governance', await idOf('ITR-2026-0006')]] as const) {
      await open(page, id, 'bea-lin', SIZES.narrow);
      const f = await widthFacts(page);
      note('1e', `${what}: sideways px, cut off`, f);
      if (f.sideways > 0) bad.push(`${what}: ${f.sideways}px sideways, cut: ${f.cut.join(' | ')}`);
      if (what === 'kept check') {
        await page.getByRole('button', { name: W.ask }).click();
        const g = await widthFacts(page);
        if (g.sideways > 0) bad.push(`${what} with a reason open: ${g.sideways}px`);
      }
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });
});

// ══ check 1f: every step that opens has its button in view, with an empty box and with six lines of text ═══════════════════════════════
test.describe('check 1f: the button of an opened step is in view', () => {
  test.beforeAll(freshServer);
  const SIX = 'Line one of six.\nLine two of six.\nLine three of six.\nLine four of six.\nLine five of six.\nLine six of six.';
  for (const size of [SIZES.edge, SIZES.laptop]) {
    test(`1f: ${size.join('x')}`, async ({ page }) => {
      const bad: string[] = [];
      const inView = async (what: string, button: Locator, box: Locator): Promise<void> => {
        for (const [state, text] of [['empty', ''], ['six lines', SIX]] as const) {
          await box.fill(text);
          const r = await rectOf(button);
          note('1f', `${size.join('x')} ${what} ${state}`, { top: Math.round(r.top), bottom: Math.round(r.bottom) });
          if (!inWindow(r, size)) bad.push(`${size.join('x')} ${what} (${state}): button ${Math.round(r.top)}..${Math.round(r.bottom)} in a window ${size[1]} high`);
        }
      };
      const textbox = (): Locator => page.getByRole('textbox').last();
      // triage with a kept check: add Legal, the message step, disqualify, add by chip
      await open(page, await fresh(true), 'bea-lin', size);
      await page.getByRole('button', { name: W.addLegal }).click();
      await inView('Add Legal', page.getByRole('button', { name: /^Add Legal$/ }), textbox());
      await page.getByRole('button', { name: W.cancel }).click();
      await page.getByRole('button', { name: W.ask }).click();
      await inView('Request more information', page.getByRole('button', { name: /^Request more information$/ }), textbox());
      await page.getByRole('button', { name: W.cancel }).click();
      await page.getByRole('button', { name: W.disqualify }).click();
      await inView('Disqualify', page.getByRole('button', { name: /^Disqualify$/ }), textbox());
      await page.getByRole('button', { name: W.cancel }).click();
      await open(page, await fresh(), 'bea-lin', size);
      await page.getByRole('button', { name: W.chip('Security') }).click();
      await inView('Add Security', page.getByRole('button', { name: /^Add Security$/ }), page.getByRole('textbox', { name: W.reasonBox }));
      // undo (after a step) and back to the coordinator (details)
      await page.getByRole('button', { name: W.cancel }).click();
      await page.getByRole('button', { name: W.disqualify }).click();
      await page.getByRole('textbox', { name: /^Why is it being disqualified/ }).fill('Out of scope.');
      await page.getByRole('button', { name: /^Disqualify$/ }).click();
      await page.getByRole('button', { name: W.undoOpen }).click({ timeout: 5000 });
      await inView('Undo', page.getByRole('button', { name: /^Undo / }).last(), textbox());
      // a misroute flag
      const flagged = await inDomainReview(['security', 'legal']);
      await post(`/api/submissions/${flagged}/domains/security/misroute-flags`, 'reviewer-security', { reason: 'Not for Security.' });
      await open(page, flagged, 'bea-lin', size);
      await page.getByRole('button', { name: /^Remove Security…/ }).click();
      await inView('Remove Security', page.getByRole('button', { name: /^Remove Security$/ }), textbox());
      await page.getByRole('button', { name: W.cancel }).click();
      await page.getByRole('button', { name: /^Keep Security…/ }).click();
      await inView('Keep Security', page.getByRole('button', { name: /^Keep Security$/ }), textbox());
      expect(bad, bad.join('\n')).toEqual([]);
    });
  }
});

// ══ check 7: a reason marks the right answer in the left pane; at 390 the words open under it ═══════════════════════════════════════
test.describe('check 7: a reason marks its answer', () => {
  test.beforeAll(freshServer);

  test('7a: pressing a reason marks the answer in the left pane and scrolls it into view', async ({ page }) => {
    const id = await fresh(true);
    await open(page, id, 'bea-lin', SIZES.laptop);
    const answer = page.getByRole('button', { name: /Will this request require a new or changed agreement\?: No/ });
    await answer.click();
    const marked = leftPane(page).locator('mark, [data-marked], [data-evidence-active], [aria-current="true"]').first();
    await expect(marked).toBeVisible();
    const pane = await rectOf(leftPane(page));
    const r = await rectOf(marked);
    note('7a', 'marked answer box inside the left pane', { pane, r });
    expect(r.top >= pane.top - 1 && r.bottom <= pane.bottom + 1).toBe(true);
    const text = await marked.innerText();
    expect(text.toLowerCase()).toMatch(/new or changed agreement|terms of use|^no$/);
  });

  test('7b: at 390 the words open under the reason that was pressed', async ({ page }) => {
    const id = await fresh(true);
    await open(page, id, 'bea-lin', SIZES.phone);
    const reason = page.getByRole('button', { name: /Will this request require a new or changed agreement\?: No/ });
    await reason.click();
    const words = page.locator('main').getByText('“No”', { exact: true }).first();
    await expect(words).toBeVisible();
    const under = await words.evaluate((w, r) => ({ wTop: w.getBoundingClientRect().top, rBottom: (r as Element).getBoundingClientRect().bottom }), await reason.elementHandle());
    note('7b', 'the words start below the reason button', under);
    expect(under.wTop).toBeGreaterThanOrEqual(under.rBottom - 1);
    expect(under.wTop - under.rBottom, 'the words sit directly under it').toBeLessThan(120);
    expect(inWindow(await rectOf(words), SIZES.phone)).toBe(true);
  });
});

// ══ check 8: a person without the right sees a 403 page and nothing of the request ═════════════════════════════════════════════════════
test.describe('check 8: no right, no request', () => {
  test.beforeAll(freshServer);

  for (const who of ['sam-ortiz', 'jamie-doe', 'reviewer-security'] as const) {
    test(`8: ${who} sees the 403 page and none of the request`, async ({ page }) => {
      const id = await idOf('ITR-2026-0001');
      const title = (await workList()).items.find((i) => i.id === id)!.title;
      await open404(page, id, who);
      const text = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
      expect(text).toContain(W.notAvailable);
      for (const secret of [title, 'ITR-2026-0001', 'Medication', 'The request', 'Details']) expect(text, `"${secret}" must not appear`).not.toContain(secret);
      await expect(foot(page)).toHaveCount(0);
    });
  }
});
async function open404(page: Page, id: string, who: Who): Promise<void> {
  await page.setViewportSize({ width: 1366, height: 768 });
  await signIn(page, who);
  await page.goto(`/submissions/${id}/workspace`);
  await expect(page.getByText(W.notAvailable)).toBeVisible();
}

// ══ check 9: console: no React error ═════════════════════════════════════════════════════════════════════════════════════════════════
test.describe('check 9: console', () => {
  test.beforeAll(freshServer);

  test('9: no React error or warning on the page, through its states', async ({ page }) => {
    const bad: string[] = [];
    page.on('console', (m) => {
      const t = m.text();
      if ((m.type() === 'error' || m.type() === 'warning') && !/Failed to load resource|net::ERR|status of (4|5)\d\d/.test(t)) bad.push(`${m.type()}: ${t.slice(0, 300)}`);
    });
    page.on('pageerror', (e) => bad.push(`pageerror: ${e.message}`));
    await open(page, await fresh(true));
    await page.getByRole('button', { name: W.addLegal }).click();
    await page.getByRole('textbox').last().fill('The text names new terms of use.');
    await page.getByRole('button', { name: /^Add Legal$/ }).click();
    await expect(page.getByText(/Added Legal\./).first()).toBeVisible();
    await page.getByRole('button', { name: W.ask }).click();
    await page.getByRole('button', { name: W.cancel }).click();
    await page.getByRole('button', { name: W.details }).click();
    await page.keyboard.press('Escape');
    await open(page, await idOf('ITR-2026-0001'));
    await page.getByText(W.doorsFold).first().click();
    await open(page, await idOf('ITR-2026-0006'));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.setViewportSize({ width: 1024, height: 659 });
    note('9', 'console messages', bad);
    expect(bad, bad.join('\n')).toEqual([]);
  });
});
