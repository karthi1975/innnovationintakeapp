// ARCH-all-screens S24, acceptance 4: the title of a request travels from Home to its page and back (docs/design/MOTION-and-titles.md, moment 1: 240 ms,
// the title only); with reduced motion nothing travels and no animation is running after any step. Measured in the browser: every call of
// document.startViewTransition, and every running animation sampled on each frame.
import { expect, test, type Page } from '@playwright/test';
import { freshServer, hooks, inReview, make, note, openHome, SETS, sign } from './support/requester.ts';

hooks('home-motion');
let id = '';
const TITLE = 'Title that travels between the list and the page';
test.beforeAll(async () => {
  await freshServer();
  id = await make(TITLE);
  await inReview(id, SETS.six);
  await sign(id, 'security');
});

interface Seen {
  calls: number;
  anims: { pseudo: string; ms: number; name: string; ring: boolean }[];
}
async function watch(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { __vt: { calls: number; anims: Map<string, { pseudo: string; ms: number; name: string; ring: boolean }> } };
    w.__vt = { calls: 0, anims: new Map() };
    const orig = document.startViewTransition?.bind(document);
    if (orig) document.startViewTransition = ((cb?: () => void) => ((w.__vt.calls += 1), orig(cb))) as typeof document.startViewTransition;
    const tick = (): void => {
      for (const a of document.getAnimations()) {
        const e = a.effect as KeyframeEffect | null;
        const t = e?.getTiming();
        const key = `${e?.pseudoElement ?? ''}|${(a as CSSAnimation).animationName ?? ''}|${t?.duration}`;
        if (!w.__vt.anims.has(key)) w.__vt.anims.set(key, { pseudo: e?.pseudoElement ?? '', ring: Boolean((e?.target as Element | null)?.closest?.('[role="progressbar"], .fui-Spinner')), ms: Number(t?.duration ?? 0), name: (a as CSSAnimation).animationName ?? (a as CSSTransition).transitionProperty ?? '' });
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}
const seen = (page: Page): Promise<Seen> =>
  page.evaluate(() => {
    const w = window as unknown as { __vt: { calls: number; anims: Map<string, { pseudo: string; ms: number; name: string; ring: boolean }> } };
    return { calls: w.__vt.calls, anims: [...w.__vt.anims.values()] };
  });
/** Animations running now, after the pages' own first reads are drawn (the turning ring while a page is first read is the one allowed loop, and stands still with reduced motion). */
async function running(page: Page): Promise<number> {
  await page.locator('[role="progressbar"]').first().waitFor({ state: 'hidden', timeout: 10_000 }).catch(() => undefined);
  await page.waitForLoadState('networkidle');
  // a colour that changes by itself (a button that became ready) is a 0.01 ms transition: it is gone by the next frame, so wait a few frames
  await page.waitForTimeout(150);
  const now = await page.evaluate(() => document.getAnimations().map((a) => `${(a as CSSAnimation).animationName ?? ''} ${(a.effect as KeyframeEffect).getTiming().duration}ms on ${((a.effect as KeyframeEffect).target as Element | null)?.tagName} "${(((a.effect as KeyframeEffect).target as Element | null)?.textContent ?? '').slice(0, 30)}" ${a.playState}`));
  if (now.length > 0) note(4, 'running', now);
  return now.length;
}

async function opened(page: Page): Promise<void> {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await watch(page);
  await openHome(page);
  await expect(page.getByRole('link', { name: TITLE })).toBeVisible();
}
const travelling = (a: Seen['anims']): Seen['anims'] => a.filter((x) => x.pseudo.startsWith('::view-transition') && x.ms > 0);

test('4: with motion on, opening a request from Home starts one view transition: the title travels, in 240 ms', async ({ page }) => {
  await opened(page);
  const before = await seen(page);
  await page.getByRole('link', { name: TITLE }).click();
  await expect(page.getByRole('heading', { level: 1, name: new RegExp(TITLE) })).toBeVisible();
  await page.waitForTimeout(600);
  const out = await seen(page);
  note(4, 'going to the page', { calls: out.calls - before.calls, animations: travelling(out.anims) });
  expect(out.calls - before.calls, 'one view transition for one press').toBe(1);
  expect(Math.max(0, ...travelling(out.anims).map((a) => a.ms)), 'the title takes 240 ms').toBe(240);
  expect(await running(page), 'nothing is left running').toBe(0);
});

test('4: with motion on, going back to Home starts one view transition of at most 240 ms and leaves nothing running', async ({ page }) => {
  await opened(page);
  await page.getByRole('link', { name: TITLE }).click();
  await expect(page.getByRole('heading', { level: 1, name: new RegExp(TITLE) })).toBeVisible();
  await page.waitForTimeout(600);
  const mid = await seen(page);
  await page.getByRole('link', { name: /Home/ }).first().click();
  await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeVisible();
  await page.waitForTimeout(600);
  const back = await seen(page);
  note(4, 'going back', { calls: back.calls - mid.calls, animations: travelling(back.anims) });
  expect(back.calls - mid.calls, 'one view transition for the way back').toBe(1);
  expect(Math.max(0, ...travelling(back.anims).map((a) => a.ms))).toBeLessThanOrEqual(240);
  expect(await running(page)).toBe(0);
  // nothing else moves: every animation seen on the two pages that is not a view transition is short
  const other = back.anims.filter((a) => !a.pseudo.startsWith('::view-transition') && a.ms > 240 && !a.ring);
  note(4, 'any other animation over 240 ms', other);
  expect(other, 'only the table of moments moves').toEqual([]);
});

test('4: with reduced motion the title does not travel: no view transition, nothing running after opening or going back', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await watch(page);
  await openHome(page);
  await expect(page.getByRole('link', { name: TITLE })).toBeVisible();
  expect(await running(page)).toBe(0);
  await page.getByRole('link', { name: TITLE }).click();
  await expect(page.getByRole('heading', { level: 1, name: new RegExp(TITLE) })).toBeVisible();
  expect(await running(page), 'after opening').toBe(0);
  await page.getByRole('link', { name: /Home/ }).first().click();
  await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeVisible();
  expect(await running(page), 'after going back').toBe(0);
  const s = await seen(page);
  note(4, 'reduced motion', { calls: s.calls, animations: s.anims });
  expect(s.calls, 'no view transition was started').toBe(0);
  expect(s.anims.filter((a) => a.ms > 0 && a.pseudo !== ''), 'no pseudo-element animation').toEqual([]);
});

test('4: with reduced motion opening a domain box leaves no animation running (Fluent holds a 1 ms one unless it is switched off)', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openHome(page);
  await page.getByRole('link', { name: TITLE }).click();
  await expect(page.getByRole('heading', { level: 1, name: new RegExp(TITLE) })).toBeVisible();
  await page.getByRole('button', { name: /^Security: why/ }).click();
  await expect(page.getByRole('dialog', { name: 'Security' })).toBeVisible();
  const held = await page.evaluate(() => document.getAnimations().map((a) => `${(a.effect as KeyframeEffect).getTiming().duration} ms, fill ${(a.effect as KeyframeEffect).getTiming().fill}, ${a.playState}`));
  note(4, 'animations after opening a domain box', held);
  expect(held).toEqual([]);
});
