// What is fixed to the window (the sticky header from 720 px, a foot, the line that stays under a title) and the cursor: shared by layout.phone.spec.ts.
import type { Page } from '@playwright/test';

/** Sizes of S36 step 1: 320 and 390 phones, 719 and 720 either side of the header's breakpoint, 1440 desk. */
export const WIDTHS = [
  [320, 700],
  [390, 844],
  [719, 900],
  [720, 900],
  [1440, 900],
] as const;

export interface Seen {
  /** The cursor (or caret) is under something fixed to the window. */
  covered: string[];
  /** The line that stays is drawn over the header. */
  stayOverHeader: string[];
  /** The page is wider than the window. */
  sideways: string[];
  /** The cursor is outside the window. */
  outside: string[];
  stops: number;
}

/** What is wrong with the page at this moment, as seen from the focused element. */
export const look = (page: Page): Promise<Omit<Seen, 'stops'>> =>
  page.evaluate(() => {
    const out = { covered: [] as string[], stayOverHeader: [] as string[], sideways: [] as string[], outside: [] as string[] };
    const name = (el: Element): string => (el.getAttribute('aria-label') ?? el.textContent ?? el.tagName).replace(/\s+/g, ' ').trim().slice(0, 50) || el.tagName;
    const pinned = [...document.querySelectorAll<HTMLElement>('body *')].filter((n) => {
      const s = getComputedStyle(n);
      if (s.position !== 'fixed' && s.position !== 'sticky') return false;
      if (s.visibility === 'hidden' || s.display === 'none' || Number(s.opacity) === 0) return false;
      const r = n.getBoundingClientRect();
      return r.width > 1 && r.height > 1;
    });
    const el = document.activeElement as HTMLElement | null;
    // the "Skip to main content" link is meant to stand over the header while it has the cursor (z-index 1000)
    if (el && el !== document.body && el.getAttribute('href') !== '#main-content') {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        for (const p of pinned) {
          if (p.contains(el) || el.contains(p)) continue;
          const b = p.getBoundingClientRect();
          if (r.bottom > b.top + 1 && r.top < b.bottom - 1 && r.right > b.left + 1 && r.left < b.right - 1) out.covered.push(`${name(el)} (${Math.round(r.top)}-${Math.round(r.bottom)}) is under ${p.tagName.toLowerCase()}${p.dataset['stay'] !== undefined ? '[stay line]' : ''} "${name(p)}" (${Math.round(b.top)}-${Math.round(b.bottom)})`);
        }
        // outside: the top edge is not in the window, or less than half of it is (a tall box 20 px under the edge is the browser's own way of focusing)
        const seenPart = Math.min(r.bottom, innerHeight) - Math.max(r.top, 0);
        if (r.top < -1 || r.top > innerHeight - 1 || seenPart < r.height / 2) out.outside.push(`${name(el)} (${Math.round(r.top)}-${Math.round(r.bottom)} of ${innerHeight})`);
      }
    }
    const header = document.querySelector('header');
    const stay = document.querySelector<HTMLElement>('[data-stay="shown"]');
    if (header && stay) {
      const h = header.getBoundingClientRect();
      const s = stay.getBoundingClientRect();
      if (h.bottom > 1 && h.top < innerHeight && s.bottom > h.top + 1 && s.top < h.bottom - 1) out.stayOverHeader.push(`stay line (${Math.round(s.top)}-${Math.round(s.bottom)}) over header (${Math.round(h.top)}-${Math.round(h.bottom)})`);
    }
    if (document.documentElement.scrollWidth > innerWidth + 1) out.sideways.push(`scrollWidth ${document.documentElement.scrollWidth} > ${innerWidth}`);
    return out;
  });

/** Tab from the top through the page; every stop is looked at. Stops at `until` (text of the focused element) or after `max` presses. */
export async function tabWalk(page: Page, max = 70): Promise<Seen> {
  const seen: Seen = { covered: [], stayOverHeader: [], sideways: [], outside: [], stops: 0 };
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  for (let i = 0; i < max; i += 1) {
    await page.keyboard.press('Tab');
    const at = await page.evaluate(() => (document.activeElement === document.body ? '' : (document.activeElement?.tagName ?? '')));
    if (at === '') break;
    seen.stops += 1;
    const l = await look(page);
    for (const k of ['covered', 'stayOverHeader', 'sideways', 'outside'] as const) for (const x of l[k]) if (!seen[k].includes(x)) seen[k].push(x);
  }
  return seen;
}

/** Scrolls down in steps and looks at each place (the stay line over the header, sideways scroll). */
export async function scrollWalk(page: Page): Promise<Pick<Seen, 'stayOverHeader' | 'sideways'>> {
  const out = { stayOverHeader: [] as string[], sideways: [] as string[] };
  const max = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  for (let y = 0; y <= max; y += 150) {
    await page.evaluate((v) => window.scrollTo(0, v), y);
    await page.waitForTimeout(160);
    const l = await look(page);
    for (const x of l.stayOverHeader) out.stayOverHeader.push(`y=${y}: ${x}`);
    for (const x of l.sideways) if (!out.sideways.includes(x)) out.sideways.push(x);
  }
  return out;
}
