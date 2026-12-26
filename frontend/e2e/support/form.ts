// Shared by the form, check and reply checks (form.*.spec.ts, reply.*.spec.ts): a request filled by the keyboard alone, the foot over the cursor,
// the persistent Chrome with the text at 200%. Nothing here asserts anything about a page, except where the name says "expect".
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium, expect, type BrowserContext, type Page } from '@playwright/test';
import { useReviewApi as routeToReviewApi } from './domainReview.ts';
import { signIn } from './coordinator.ts';

export const PICTURES = process.env['FORM_PICTURES'] ?? fileURLToPath(new URL('../.artifacts/', import.meta.url));
export const PARTS = ['Your request', 'Outcome', 'IT services', 'Design and data', 'New work, AI and effort'] as const;

export interface Focus {
  tag: string;
  role: string;
  type: string;
  name: string;
  checked: boolean;
  text: string;
  inFoot: boolean;
}

/** What has the cursor now: its kind, its name (label or text) and whether it stands in the foot (the buttons under the form). */
export const focused = (page: Page): Promise<Focus> =>
  page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el) return { tag: '', role: '', type: '', name: '', checked: false, text: '', inFoot: false };
    const input = el as HTMLInputElement;
    const labelled = el.getAttribute('aria-label') ?? input.labels?.[0]?.textContent ?? '';
    const group = el.closest('[role="radiogroup"],[role="group"]');
    const groupName = group?.getAttribute('aria-labelledby') ? document.getElementById(group.getAttribute('aria-labelledby')!)?.textContent ?? '' : group?.getAttribute('aria-label') ?? '';
    const foot = [...document.querySelectorAll<HTMLElement>('main button')].find((b) => /^(Continue|Back to check your answers|Send )/.test((b.textContent ?? '').trim()))?.parentElement;
    return {
      tag: el.tagName.toLowerCase(),
      role: el.getAttribute('role') ?? (input.type === 'radio' ? 'radio' : input.type === 'checkbox' ? 'checkbox' : el.tagName === 'TEXTAREA' || input.type === 'text' ? 'textbox' : el.tagName.toLowerCase()),
      type: input.type ?? '',
      name: `${labelled.trim()}${groupName ? ` | ${groupName.trim()}` : ''}`.replace(/\s+/g, ' ').slice(0, 160),
      checked: input.checked === true,
      text: (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 80),
      inFoot: foot ? foot.contains(el) : false,
    };
  });

/** The cursor is under the foot, or the foot is over it: the rectangles overlap while the foot is fixed to the window. Empty answer: it is not. */
export const coveredByFoot = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return '';
    const foots = [...document.querySelectorAll<HTMLElement>('main *')].filter((n) => getComputedStyle(n).position === 'sticky' && getComputedStyle(n).bottom !== 'auto' && n.querySelector('button'));
    const r = el.getBoundingClientRect();
    for (const f of foots) {
      if (f.contains(el)) continue;
      const b = f.getBoundingClientRect();
      if (r.width > 0 && r.bottom > b.top + 1 && r.top < b.bottom - 1 && r.right > b.left && r.left < b.right) return `${(el.getAttribute('aria-label') ?? el.textContent ?? el.tagName).trim().slice(0, 50)} (${Math.round(r.top)}-${Math.round(r.bottom)}) is under the foot (${Math.round(b.top)}-${Math.round(b.bottom)})`;
    }
    return '';
  });

export const DONE_WORDS = /^(Continue|Back to check your answers)$/;

/**
 * One part filled by the keyboard alone: Tab to each field, answer it, stop with the cursor on the foot's red button (not pressed).
 * A yes/no question gets "No"; a text box gets a made-up line; the owner is found by typing. `each` is called at every stop (the checks of the caller).
 */
export async function fillPartByKeys(page: Page, each?: (f: Focus) => Promise<void>): Promise<string[]> {
  const seen: string[] = [];
  for (let i = 0; i < 40; i += 1) {
    await page.keyboard.press('Tab');
    const f = await focused(page);
    await each?.(f);
    if (f.tag === 'button' && f.inFoot && (DONE_WORDS.test(f.text) || /^Send /.test(f.text))) return seen;
    if (f.inFoot) continue;
    seen.push(`${f.role}:${f.name}`);
    if (f.role === 'radio') {
      if (!f.checked) {
        if (/^Yes$/.test(f.text) || (await page.evaluate(() => (document.activeElement as HTMLInputElement).labels?.[0]?.textContent === 'Yes'))) await page.keyboard.press('ArrowRight');
        else await page.keyboard.press('Space');
      }
    } else if (f.role === 'combobox') {
      await page.keyboard.type('Riley');
      await page.getByRole('option').first().waitFor({ timeout: 5000 });
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
    } else if (f.role === 'textbox') {
      const was = await page.evaluate(() => (document.activeElement as HTMLInputElement).value);
      if (was === '') await page.keyboard.type('Nurses on four wards walk a long way to fetch what they need.');
    } else if (f.role === 'checkbox') {
      if (!f.checked) await page.keyboard.press('Space');
    }
  }
  throw new Error(`no Continue in 40 Tab presses; stops: ${seen.join(' > ')}`);
}

/** Opens Home as Jamie, a new request is started and every part filled by the keyboard, with the cursor left on Send of the check page. Returns the id. */
export async function startAtHomeByKeys(page: Page): Promise<string> {
  await page.goto('/home');
  await expect(page.getByRole('button', { name: 'Start an IT request' })).toBeVisible({ timeout: 15_000 });
  for (let i = 0; i < 12; i += 1) {
    await page.keyboard.press('Tab');
    if ((await focused(page)).text === 'Start an IT request') break;
  }
  expect((await focused(page)).text).toBe('Start an IT request');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: PARTS[0] })).toBeVisible({ timeout: 15_000 });
  const id = /submissions\/([^/]+)\//.exec(page.url())![1]!;
  for (const [i, part] of PARTS.entries()) {
    await expect(page.getByRole('heading', { level: 1, name: part })).toBeVisible();
    await expect(page.getByText(`Part ${i + 1} of 5`).first()).toBeVisible();
    await fillPartByKeys(page);
    await page.keyboard.press('Enter');
  }
  await expect(page.getByRole('heading', { level: 1, name: 'Check and send' })).toBeVisible();
  return id;
}

// ── Chrome with the text at 200% ──────────────────────────────────────────────────────────────────────────────────────────────────────
/**
 * The browser's own text size, doubled (Settings > Appearance > Font size > Custom): a profile of its own, in a folder made for the check,
 * with `default_font_size` 32 (16 is the usual). It is never the Director's profile.
 */
export async function bigTextContext(dir: string, size: readonly [number, number], who: Parameters<typeof signIn>[1]): Promise<{ context: BrowserContext; page: Page }> {
  mkdirSync(`${dir}/Default`, { recursive: true });
  const { writeFileSync } = await import('node:fs');
  writeFileSync(`${dir}/Default/Preferences`, JSON.stringify({ webkit: { webprefs: { default_font_size: 32, default_fixed_font_size: 26, minimum_font_size: 0 } } }));
  const context = await chromium.launchPersistentContext(dir, {
    channel: 'chrome',
    headless: true,
    viewport: { width: size[0], height: size[1] },
    locale: 'en-US',
    timezoneId: 'UTC',
    reducedMotion: 'reduce',
    baseURL: 'http://127.0.0.1:5174',
  });
  await routeToReviewApi(context);
  const page = context.pages()[0] ?? (await context.newPage());
  await signIn(page, who);
  return { context, page };
}

/** Every question without an answer on this part gets "No" (or the first choice); used for the questions an answer opens. */
export async function answerGaps(page: Page): Promise<void> {
  for (let i = 0; i < 8; i += 1) {
    const open = await page.getByRole('radiogroup').evaluateAll((gs) => gs.map((g, k) => ({ k, none: !g.querySelector('input:checked') })).filter((x) => x.none).map((x) => x.k));
    if (open.length === 0) return;
    const g = page.getByRole('radiogroup').nth(open[0]!);
    const no = g.getByRole('radio', { name: 'No', exact: true });
    await ((await no.count()) > 0 ? no : g.getByRole('radio').first()).check();
    await page.waitForTimeout(250);
  }
}

/** A draft of Jamie's that goes to four IT domains (Data, Applications, AI and Project Management with them), left on the check page. */
export async function routedDraft(page: Page, id: string): Promise<void> {
  const yes = (part: string, q: RegExp) => page.getByRole('radiogroup', { name: q }).getByRole('radio', { name: 'Yes' }).check().then(() => answerGaps(page)).then(() => part);
  await page.goto(`/submissions/${id}/edit?step=4`);
  await expect(page.getByRole('heading', { level: 1, name: 'Design and data' })).toBeVisible({ timeout: 15_000 });
  await yes('4', /nonpublic data/);
  await yes('4', /application\?/);
  await page.getByRole('checkbox', { name: 'Change or new feature' }).check();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'New work, AI and effort' })).toBeVisible();
  await yes('5', /artificial intelligence/);
  await page.getByRole('textbox', { name: /What would the AI do/ }).fill('Suggest ward names.');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Check and send' })).toBeVisible();
}
