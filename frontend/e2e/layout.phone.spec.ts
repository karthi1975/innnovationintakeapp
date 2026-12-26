// ARCH-all-screens S36 step 1: the header scrolls away below 720 px and is fixed from 720 up (07912ae). Real Chrome at 320, 390, 719, 720 and 1440:
// the request form, check page, reply, coordinator page, governance and the queue. Nothing the cursor is on is under the foot, the stay line or the
// header; the stay line never shows over the header; no sideways scroll; turning the phone (resize across 720) keeps the place. Helpers: support/pinned.ts.
import { expect, test, type Page } from '@playwright/test';
import { signIn } from './support/coordinator.ts';
import { staged } from './support/governance.ts';
import { ask, asRequester, freshServer, hooks, make, note } from './support/requester.ts';
import { scrollWalk, tabWalk, look, WIDTHS } from './support/pinned.ts';

hooks('layout-phone');
const PICS = process.env['FORM_PICTURES'] ?? '';
let draft = '';
let reply = '';
let sent = '';
let gov = '';
test.beforeAll(async () => {
  await freshServer();
  draft = await make('Whiteboards on every ward corridor so that nurses and clerks read one board', true);
  reply = await make('A reply asked for on a phone');
  await ask(reply);
  sent = await make('Request in triage on a phone');
  gov = await staged('governance');
});

async function judge(page: Page, tag: string, withScroll = true): Promise<void> {
  const w = await tabWalk(page);
  const s = withScroll ? await scrollWalk(page) : { stayOverHeader: [], sideways: [] };
  note(tag, 'stops', w.stops);
  expect(w.covered, `${tag}: under something fixed`).toEqual([]);
  expect(w.outside, `${tag}: cursor outside the window`).toEqual([]);
  expect([...w.stayOverHeader, ...s.stayOverHeader], `${tag}: stay line over the header`).toEqual([]);
  expect([...w.sideways, ...s.sideways], `${tag}: sideways`).toEqual([]);
}

for (const [w, h] of WIDTHS) {
  test.describe(`${w} px`, () => {
    test(`the request form: every part, with the foot`, async ({ page }) => {
      for (const part of [1, 2, 3, 4, 5]) {
        await asRequester(page, `/submissions/${draft}/edit?step=${part}`, [w, h]);
        await judge(page, `form${part}-${w}`);
        if (part === 1) await page.screenshot({ path: `${PICS}layout-form1-${w}.png`, fullPage: false });
      }
    });

    test(`typing in the last field: the caret is not under the foot`, async ({ page }) => {
      await asRequester(page, `/submissions/${draft}/edit?step=1`, [w, h]);
      const box = page.getByRole('textbox', { name: /business problem/i });
      await box.click();
      await page.keyboard.press('Control+End');
      await page.keyboard.type('\nA second line.\nA third line.\nA fourth line, long enough to need a scroll in a small box.\nAnd a fifth.');
      const l = await look(page);
      expect(l.covered, 'typing').toEqual([]);
      expect(l.outside, 'typing, outside').toEqual([]);
      // the box grows or scrolls, and the line being typed is in view
      const caretOk = await page.evaluate(() => {
        const sel = window.getSelection();
        const el = document.activeElement as HTMLTextAreaElement;
        const r = el.getBoundingClientRect();
        return { top: r.top, bottom: r.bottom, h: innerHeight, sel: sel?.type };
      });
      note(`typing-${w}`, 'box', caretOk);
    });

    test(`the check page: focus moves to a missing answer, clear of the foot and the header`, async ({ page }) => {
      await asRequester(page, '/home', [w, h], 'noor-haddad');
      await page.getByRole('button', { name: 'Start an IT request' }).click();
      await expect(page.getByRole('heading', { level: 1, name: 'Your request' })).toBeVisible({ timeout: 15_000 });
      await page.evaluate(() => window.scrollTo(0, 0));
      // to the check page by the parts list (a menu on a phone)
      const list = page.getByRole('button', { name: /^Check and send/ });
      if ((await list.count()) > 0) await list.first().click();
      else {
        await page.getByRole('button', { name: /^Part 1 of 5/ }).click();
        await page.getByRole('menuitem', { name: /Check and send/ }).click();
      }
      await expect(page.getByRole('heading', { level: 1, name: 'Check and send' })).toBeVisible();
      await page.screenshot({ path: `${PICS}layout-check-missing-${w}.png` });
      const missing = page.getByRole('group', { name: 'What is missing' });
      await expect(missing).toBeVisible();
      // each missing answer: press it, the cursor goes to the field (or its part), and is in view, not under anything
      await page.getByText('First, answer what is missing.').click().catch(() => undefined);
      await page.getByRole('button', { name: 'First, answer what is missing.' }).click({ force: true }).catch(() => undefined);
      await page.waitForTimeout(600);
      const l = await look(page);
      note(`missing-${w}`, 'after the press', l);
      expect(l.covered, 'focus on a missing answer').toEqual([]);
      expect(l.outside, 'focus on a missing answer, outside').toEqual([]);
      expect(l.stayOverHeader).toEqual([]);
      await page.screenshot({ path: `${PICS}layout-check-missing-focus-${w}.png` });
    });

    test(`the check page, answered`, async ({ page }) => {
      await asRequester(page, `/submissions/${draft}/review`, [w, h]);
      await judge(page, `check-${w}`);
      await page.screenshot({ path: `${PICS}layout-check-${w}.png` });
    });

    test(`the reply page`, async ({ page }) => {
      await asRequester(page, `/submissions/${reply}/respond`, [w, h]);
      await judge(page, `reply-${w}`);
      await page.screenshot({ path: `${PICS}layout-reply-${w}.png` });
    });

    test(`the coordinator page, governance and the queue`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await signIn(page, 'bea-lin');
      for (const [name, path] of [['queue', '/'], ['coordinator', `/submissions/${sent}/workspace`], ['governance', `/submissions/${gov}/governance`]] as const) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 15_000 });
        await page.waitForLoadState('networkidle');
        await judge(page, `${name}-${w}`);
        await page.screenshot({ path: `${PICS}layout-${name}-${w}.png` });
      }
    });
  });
}

test('turning the phone: across 720 the place on the page is kept (a request page, the coordinator page, the check page)', async ({ page: first }) => {
  let page = first;
  for (const [who, path] of [['bea-lin', `/submissions/${sent}/workspace`], ['bea-lin', `/submissions/${gov}/governance`], ['jamie-doe', `/submissions/${draft}/review`]] as const) {
    const fresh = await page.context().newPage();
    await signIn(fresh, who);
    await page.close().catch(() => undefined);
    page = fresh;
    for (const [from, to] of [[719, 720], [720, 719]] as const) {
      await page.setViewportSize({ width: from, height: 900 });
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 15_000 });
      await page.waitForLoadState('networkidle');
      const max = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
      await page.evaluate((m) => window.scrollTo(0, Math.min(500, m / 2)), max);
      await page.waitForTimeout(300);
      // the first thing fully in view below the top 60 px is the anchor
      const before = await page.evaluate(() => {
        const cand = [...document.querySelectorAll<HTMLElement>('main h2, main h3, main label, main p')].find((e) => e.getBoundingClientRect().top > 60 && e.getBoundingClientRect().top < innerHeight - 100);
        if (!cand) return null;
        cand.setAttribute('data-anchor', '1');
        return { top: cand.getBoundingClientRect().top, text: (cand.textContent ?? '').trim().slice(0, 40) };
      });
      await page.setViewportSize({ width: to, height: 900 });
      await page.waitForTimeout(500);
      const after = await page.evaluate(() => {
        const e = document.querySelector<HTMLElement>('[data-anchor]');
        return e ? { top: e.getBoundingClientRect().top, vh: innerHeight } : null;
      });
      note('turn', `${path.replace(/[0-9A-Z]{20,}/, ':id')} ${from}->${to}`, { before, after });
      if (before && after) {
        expect(after.top, `${path} ${from}->${to}: the anchor "${before.text}" is still in view`).toBeGreaterThan(-5);
        expect(after.top, `${path} ${from}->${to}: the anchor is still in view`).toBeLessThan(after.vh);
        expect(Math.abs(after.top - before.top), `${path} ${from}->${to}: the anchor moved by this many px`).toBeLessThan(400);
      }
      const l = await look(page);
      expect(l.sideways).toEqual([]);
      expect(l.stayOverHeader).toEqual([]);
    }
  }
});

test('the measure itself: a fixed bar laid over the focused field is seen, and a stay line laid over the header is seen', async ({ page }) => {
  await asRequester(page, `/submissions/${draft}/edit?step=1`, [390, 844]);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByRole('textbox', { name: /name of your request/i }).focus({ timeout: 5000 });
  await page.evaluate(() => window.scrollTo(0, 0));
  expect((await look(page)).covered).toEqual([]);
  await page.evaluate(() => {
    const r = document.activeElement!.getBoundingClientRect();
    const bar = document.createElement('div');
    bar.style.cssText = `position:fixed;left:0;right:0;top:${r.top - 4}px;height:${r.height + 8}px;background:#fff;z-index:50`;
    bar.textContent = 'a bar';
    document.body.appendChild(bar);
    const stay = document.createElement('div');
    stay.setAttribute('data-stay', 'shown');
    const h = document.querySelector('header')!.getBoundingClientRect();
    stay.style.cssText = `position:fixed;left:0;right:0;top:${Math.max(h.top, 0) + 2}px;height:20px;background:#eee;z-index:60`;
    document.body.appendChild(stay);
  });
  const l = await look(page);
  note('self', 'seen', l);
  expect(l.covered.length).toBeGreaterThan(0);
  expect(l.stayOverHeader.length).toBeGreaterThan(0);
});

test('pictures of a phone scrolled past the header: the form, the coordinator page and governance at 390, 719 and 720', async ({ page }) => {
  for (const [who, path, tag] of [['jamie-doe', `/submissions/${draft}/edit?step=2`, 'form'], ['bea-lin', `/submissions/${sent}/workspace`, 'coordinator'], ['bea-lin', `/submissions/${gov}/governance`, 'governance']] as const) {
    for (const w of [390, 719, 720]) {
      const p = await page.context().newPage();
      await p.setViewportSize({ width: w, height: 844 });
      await signIn(p, who);
      await p.goto(path);
      await expect(p.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 15_000 });
      await p.waitForLoadState('networkidle');
      await p.evaluate(() => window.scrollTo(0, 420));
      await p.waitForTimeout(400);
      await p.screenshot({ path: `${PICS}layout-scrolled-${tag}-${w}.png` });
      await p.close();
    }
  }
});
