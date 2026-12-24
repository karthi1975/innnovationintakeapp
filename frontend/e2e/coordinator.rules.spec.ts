// ARCH-all-screens S16: coordinator page checks, one red button, keyboard only, movement. Words and helpers: support/coordinator.ts.
import { expect, test, type Locator } from '@playwright/test';
import { SIZES, W, foot, footText, fresh, freshServer, hooks, idOf, note, open, redButtons, signIn, ws } from './support/coordinator.ts';
import { animationsSeen, focusRing, rowOf, watchAnimations, workList } from './support/queues.ts';
import { REVIEW_API } from './support/domainReview.ts';

hooks('rules');

// ══ check 4: one red button at every moment; a step that is not possible says why, and it is true ════════════════════════════════════
test.describe('check 4: one red button, and the truth about what is not possible', () => {
  test.beforeAll(freshServer);

  test('4a: one red button in every state', async ({ page }) => {
    const bad: string[] = [];
    // `want` is what must be true: 'one' where a step can be pressed, 'atMostOne' where none can (the page says why).
    const count = async (what: string, want: 'one' | 'atMostOne'): Promise<void> => {
      let reds: string[];
      const until = Date.now() + 1500;
      do {
        await page.waitForTimeout(100);
        reds = await redButtons(page);
      } while (Date.now() < until && (want === 'one' ? reds.length !== 1 : reds.length > 1));
      note('4a', `${what} (${want})`, reds);
      if (want === 'one' ? reds.length !== 1 : reds.length > 1) bad.push(`${what}: ${reds.length} red: ${reds.join(' | ')}`);
    };
    const kept = await fresh(true);
    await open(page, kept);
    await count('kept check shown', 'one');
    await page.getByRole('button', { name: W.addLegal }).click();
    await count('add Legal open, empty', 'atMostOne');
    await page.getByRole('textbox').last().fill('A reason.');
    await count('add Legal open, reason typed', 'one');
    await page.getByRole('button', { name: W.cancel }).click();
    await page.getByRole('button', { name: W.ask }).click();
    await count('request more information open, empty', 'atMostOne');
    await page.getByRole('textbox', { name: /^Your message to/ }).fill('Hello.');
    await count('request more information open, typed', 'one');
    await page.getByRole('button', { name: W.cancel }).click();
    await page.getByRole('button', { name: W.disqualify }).click();
    await page.getByRole('textbox', { name: /^Why is it being disqualified/ }).fill('Reason.');
    await count('disqualify open, typed', 'one');
    await page.getByRole('button', { name: W.cancel }).click();
    await open(page, await fresh());
    await count('plain triage', 'atMostOne');
    await page.getByRole('button', { name: W.chip('Security') }).click();
    await count('a chip chosen, no reason yet', 'atMostOne');
    await page.getByRole('textbox', { name: W.reasonBox }).fill('Holds staff data.');
    await count('a chip chosen, reason typed', 'one');
    await open(page, await idOf('ITR-2026-0001'));
    await count('domain review, step not possible', 'atMostOne');
    await open(page, await idOf('ITR-2026-0003'));
    await count('choose the body', 'atMostOne');
    await foot(page).getByRole('radio', { name: 'EAC' }).check();
    await count('body chosen', 'one');
    await open(page, await idOf('ITR-2026-0006'));
    await count('governance', 'one');
    expect(bad, bad.join('\n')).toEqual([]);
  });

  test('4b: a step that is not possible says why, and what it says is true', async ({ page }) => {
    // 1. triage with no domain: the server also refuses it
    const id = await fresh();
    await open(page, id);
    expect(await footText(page)).toContain('First, choose who reviews it.');
    const before = await ws(id);
    expect(before.routing.routedDomains).toEqual([]);
    const refused = await fetch(`${REVIEW_API}/api/submissions/${id}/transitions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'X-Local-Persona': 'bea-lin' },
      body: JSON.stringify({ transitionId: 'sendToDomains', expectedVersion: before.version }),
    });
    note('4b', 'server answer to the step the page says is not possible (no domain)', refused.status);
    expect(refused.status).toBeGreaterThanOrEqual(400);
    // 2. a kept check: the page says settle first
    const kept = await fresh(true);
    await open(page, kept);
    expect(await footText(page)).toContain('First, settle the answer above.');
    // 3. domain review with nothing signed off: the page says how many things are left, and the server agrees with the count
    const dr = await idOf('ITR-2026-0001');
    await open(page, dr);
    const said = await footText(page);
    const m = /Waiting for [^,]*?(?: and (\d+) others?)?,/.exec(said);
    const n = m ? 1 + Number(m[1] ?? 0) : Number.NaN;
    const w = await ws(dr);
    const unsigned = w.routing.routedDomains.length;
    note('4b', 'domain review: what the foot says, routed domains', { said, unsigned });
    expect(n, `the foot says: ${said}`).toBe(unsigned);
    const blocked = await fetch(`${REVIEW_API}/api/submissions/${dr}/transitions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'X-Local-Persona': 'bea-lin' },
      body: JSON.stringify({ transitionId: 'toGovernance', governanceBodyId: 'eac', expectedVersion: w.version }),
    });
    expect(blocked.status, 'the server refuses what the page says is not possible').toBeGreaterThanOrEqual(400);
    // the button is pressable-looking but does nothing
    await page.getByRole('button', { name: W.sendToGovernance }).click({ force: true });
    expect((await ws(dr)).stage).toBe('domainReview');
  });
});

// ══ check 5: keyboard only, from the queue through settling, adding two domains with one reason, sending, and back ═══════════════════
test.describe('check 5: keyboard only', () => {
  test.beforeAll(freshServer);

  test('5: queue, open, settle a kept check, add two domains with one reason, send, back to the queue', async ({ page }) => {
    const id = await fresh(true);
    const item = (await workList()).items.find((i) => i.id === id)!;
    await page.setViewportSize({ width: SIZES.laptop[0], height: SIZES.laptop[1] });
    await signIn(page, 'bea-lin');
    await page.goto('/');
    await rowOf(page, item.reference).first().waitFor();
    const lost: string[] = [];
    const watch = async (what: string): Promise<void> => {
      const f = await focusRing(page);
      if (f.tag === 'BODY' || f.tag === 'HTML') lost.push(`${what}: focus on the body`);
      else if (!f.focusVisible && f.outlineStyle === 'none') lost.push(`${what}: no focus ring on ${f.tag} "${f.text}"`);
    };
    const press = async (key: string, what: string): Promise<void> => {
      await page.keyboard.press(key);
      await watch(what);
    };
    const tabTo = async (target: Locator, what: string, max = 60): Promise<void> => {
      const before = await target.evaluate((e) => !!(document.activeElement && e.compareDocumentPosition(document.activeElement) & Node.DOCUMENT_POSITION_FOLLOWING)).catch(() => false);
      for (let i = 0; i < max; i++) {
        if (await target.evaluate((e) => e === document.activeElement).catch(() => false)) return;
        await press(before ? 'Shift+Tab' : 'Tab', `${what} (${before ? 'shift-tab' : 'tab'} ${i})`);
      }
      throw new Error(`could not reach ${what} by Tab in ${max} presses`);
    };
    await rowOf(page, item.reference).first().focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/workspace$/);
    await expect(foot(page)).toBeVisible();
    await watch('after opening');
    // settle: Add Legal…
    await tabTo(page.getByRole('button', { name: W.addLegal }), 'Add Legal…');
    await press('Enter', 'open the reason');
    await expect(page.getByRole('textbox').last()).toBeFocused();
    await page.keyboard.type('The text names new terms of use.');
    await tabTo(page.getByRole('button', { name: /^Add Legal$/ }), 'Add Legal');
    await press('Enter', 'add Legal');
    await expect(page.getByText(/Added Legal\./).first()).toBeVisible();
    await watch('after adding Legal');
    // the second kept check (patient data): add Data
    const data = page.getByRole('button', { name: /^Add Data…$/ });
    if (await data.count()) {
      await tabTo(data, 'Add Data…');
      await press('Enter', 'open Data');
      await page.keyboard.type('The text names patient data.');
      await tabTo(page.getByRole('button', { name: /^Add Data$/ }), 'Add Data');
      await press('Enter', 'add Data');
      await expect(page.getByText(/Added Data\./).first()).toBeVisible();
    }
    // two domains with one reason
    await tabTo(page.getByRole('button', { name: W.chip('Security') }), 'chip Security');
    await press('Enter', 'choose Security');
    await tabTo(page.getByRole('button', { name: W.chip('Compliance') }), 'chip Compliance');
    await press('Enter', 'choose Compliance');
    await tabTo(page.getByRole('textbox', { name: W.reasonBox }), 'the reason');
    await page.keyboard.type('Both hold staff data.');
    await tabTo(page.getByRole('button', { name: /^Add 2 IT domains$/ }), 'Add 2 IT domains');
    await press('Enter', 'add two');
    await expect(page.getByText(/Added Security and Compliance\./).first()).toBeVisible();
    await watch('after adding two');
    // send
    await tabTo(page.getByRole('button', { name: W.sendToDomains }), 'Send to domain review');
    await press('Enter', 'send');
    await expect(page.getByText('Send to domain review: done.').first()).toBeVisible();
    await watch('after sending');
    // back to the queue
    await tabTo(page.getByRole('link', { name: W.back }), 'the way back', 120);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/$/);
    await rowOf(page, item.reference).first().waitFor();
    await watch('in the queue again');
    const w = await ws(id);
    note('5', 'stored', { stage: w.stage, domains: w.routing.routedDomains });
    expect(w.stage).toBe('domainReview');
    expect(w.routing.routedDomains.sort()).toEqual(expect.arrayContaining(['compliance', 'legal', 'security']));
    expect(lost, lost.join('\n')).toEqual([]);
  });
});

// ══ check 6: the title travels; the row moves only for the own step; reduced motion: no animation ═════════════════════════════════════
test.describe('check 6: movement', () => {
  test.beforeAll(freshServer);

  test('6a: the title travels from the queue and back, and the row of the own step moves in the queue', async ({ page }) => {
    const id = await fresh();
    const item = (await workList()).items.find((i) => i.id === id)!;
    await page.setViewportSize({ width: SIZES.laptop[0], height: SIZES.laptop[1] });
    await signIn(page, 'bea-lin');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/');
    await rowOf(page, item.reference).first().waitFor();
    await page.getByRole('link', { name: item.reference }).first().click().catch(() => rowOf(page, item.reference).first().click());
    await expect(page).toHaveURL(/workspace$/);
    const title = page.getByRole('heading', { level: 1 }).first();
    await expect(title).toContainText(item.reference);
    const names = (): Promise<string[]> => page.evaluate(() => [...document.querySelectorAll('main *')].map((e) => getComputedStyle(e).getPropertyValue('view-transition-name')).filter((n) => n !== '' && n !== 'none'));
    const onPage = await names();
    note('6a', 'view-transition names on the request page', onPage);
    expect(onPage.length, 'the title carries a view-transition name').toBeGreaterThan(0);
    const seen = await page.evaluate(() => document.getAnimations().length);
    note('6a', 'animations running right after opening, with motion allowed', seen);
    // the own step: the row must be in its new place after the step, with the new words
    await page.getByRole('button', { name: W.chip('Security') }).click();
    await page.getByRole('textbox', { name: W.reasonBox }).fill('Holds staff data.');
    await page.getByRole('button', { name: /^Add Security$/ }).click();
    await page.getByRole('button', { name: W.sendToDomains }).click();
    await expect(page.getByText('Send to domain review: done.').first()).toBeVisible();
    await page.getByRole('link', { name: W.back }).click();
    await expect(page).toHaveURL(/\/$/);
    const row = rowOf(page, item.reference).first();
    await row.waitFor();
    const group = await row.evaluate((e) => e.closest('section, [role="group"], div[aria-label]')?.getAttribute('aria-label') ?? e.closest('section')?.querySelector('h2, h3')?.textContent ?? '');
    note('6a', 'row group after sending', group);
    await page.waitForTimeout(800); // the own step's row slides (240 ms); measure where it has come to rest
    const under = await row.evaluate((a) => {
      const top = a.getBoundingClientRect().top;
      const heads = [...document.querySelectorAll('main h2')].filter((h) => /^(Needs you|Waiting on others)/.test(h.textContent ?? '') && h.getBoundingClientRect().top <= top);
      return (heads.at(-1)?.textContent ?? '').trim();
    });
    note('6a', 'the heading above the row after the own step', under);
    note('6a', 'heading and row tops', await row.evaluate((r) => ({ row: Math.round(r.getBoundingClientRect().top), heads: [...document.querySelectorAll('main h2')].map((h) => `${(h.textContent ?? '').slice(0, 20)}@${Math.round(h.getBoundingClientRect().top)}`) })));
    expect((await workList()).items.find((i) => i.id === id)!.group).toBe('waiting');
    expect(under).toMatch(/^Waiting on others/);
    // the name lives only while the view transition runs; its travel is measured on the built app in queues.spec.ts
  });

  test('6b: with reduced motion nothing is animated while steps are taken', async ({ page }) => {
    const id = await fresh(true);
    await page.setViewportSize({ width: SIZES.laptop[0], height: SIZES.laptop[1] });
    await signIn(page, 'bea-lin');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(`/submissions/${id}/workspace`);
    await expect(foot(page)).toBeVisible();
    await watchAnimations(page);
    await page.getByRole('button', { name: W.addLegal }).click();
    await page.getByRole('textbox').last().fill('The text names new terms of use.');
    await page.getByRole('button', { name: /^Add Legal$/ }).click();
    await expect(page.getByText(/Added Legal\./).first()).toBeVisible();
    await page.getByRole('button', { name: W.ask }).click();
    await page.getByRole('button', { name: W.cancel }).click();
    await page.getByRole('button', { name: W.details }).click();
    await page.keyboard.press('Escape');
    const seen = (await animationsSeen(page)).filter((a) => a.ms > 1 && !(a.ms >= 1000 && /transform/.test(a.props) && /span:/.test(a.inside)));
    note('6b', 'animations seen with reduced motion', seen.map((a) => `${a.kind} ${a.name} ${a.target} ${a.props} ${a.ms}ms`));
    expect(seen, JSON.stringify(seen)).toEqual([]);
  });
});

// ══ one red button while a kept check is shown and a reason is typed in the foot, at the sizes where the foot is tallest ══════════════
test.describe('check 4c: a kept check is shown and a reason is typed in the foot', () => {
  test.beforeAll(freshServer);

  for (const size of [SIZES.laptop, SIZES.edge, SIZES.phone]) {
    test(`4c: one red button at ${size.join('x')}`, async ({ page }) => {
      await open(page, await fresh(true), 'bea-lin', size);
      await expect(page.getByText(W.keptHeading).first()).toBeVisible();
      const bad: string[] = [];
      const count = async (what: string): Promise<void> => {
        let reds: string[];
        const until = Date.now() + 1500;
        do {
          await page.waitForTimeout(100);
          reds = await redButtons(page);
        } while (Date.now() < until && reds.length !== 1);
        note('4c', `${size.join('x')} ${what}`, reds);
        if (reds.length !== 1) bad.push(`${what}: ${reds.length} red: ${reds.join(' | ')}`);
      };
      await count('kept check shown');
      await page.getByRole('button', { name: W.ask }).click();
      await page.getByRole('textbox', { name: /^Your message to/ }).fill('A message in the foot.');
      await count('reason typed in Request more information');
      await page.getByRole('button', { name: W.cancel }).click();
      await page.getByRole('button', { name: W.disqualify }).click();
      await page.getByRole('textbox', { name: /^Why is it being disqualified/ }).fill('Out of scope.');
      await count('reason typed in Disqualify');
      expect(bad, bad.join('\n')).toEqual([]);
    });
  }
});
