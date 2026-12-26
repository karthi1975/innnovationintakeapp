// Shared by the request type editor checks (editor.look.spec.ts, editor.flow.spec.ts): opening it, its panes, and what they measure.
import { expect, type Locator, type Page } from '@playwright/test';
import { api } from './queues.ts';
import { signIn } from './coordinator.ts';

export const SPONSOR = '?area=question&item=strat.sponsor';
export const outline = (page: Page): Locator => page.getByRole('navigation', { name: 'Areas of the definition' });
export const list = (page: Page): Locator => page.getByRole('group', { name: 'List of areas' });
export const editor = (page: Page): Locator => page.getByRole('region', { name: 'Editor' });
export const side = (page: Page): Locator => page.getByRole('region', { name: 'Preview and checks' });
export const panel = (page: Page): Locator => side(page).getByRole('tabpanel').getByRole('group').first();
export const row = (page: Page, name: string | RegExp): Locator => list(page).getByRole('button', { name });
export const tab = (page: Page, name: RegExp): Locator => page.getByRole('tab', { name });

/** The IT request's draft, open in the editor at this address. */
export async function openEditor(page: Page, size: readonly [number, number], search = `${SPONSOR}&tab=checks`): Promise<void> {
  await api('/api/admin/types/itRequest/draft', 'ada-park', { method: 'POST', body: {} }).catch(() => undefined); // it may be open already
  await page.setViewportSize({ width: size[0], height: size[1] });
  await signIn(page, 'ada-park');
  await page.goto(`/admin/types/itRequest${search}`);
  await expect(outline(page)).toBeVisible({ timeout: 20_000 });
  await page.waitForLoadState('networkidle');
}

export const scrollTopOf = (pane: Locator): Promise<number> => pane.evaluate((e) => e.scrollTop);
export const pageScrolls = (page: Page): Promise<boolean> =>
  page.evaluate(() => {
    window.scrollTo(0, 5000);
    const moved = window.scrollY > 0 || document.documentElement.scrollHeight > window.innerHeight;
    window.scrollTo(0, 0);
    return moved;
  });

/** Scrolls a pane to its end and says whether its last thing is fully inside it. */
export const lastReached = (pane: Locator): Promise<boolean> =>
  pane.evaluate(async (e) => {
    e.scrollTop = e.scrollHeight;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const things = [...e.querySelectorAll<HTMLElement>('button, a, input, textarea, select, p, li')].filter((x) => x.offsetHeight > 0);
    const bottom = Math.max(...things.map((x) => x.getBoundingClientRect().bottom));
    const ok = bottom <= e.getBoundingClientRect().bottom + 1;
    e.scrollTop = 0;
    return ok;
  });

/** What stands over the focused control: a heading that stays, or an edge of its pane. */
export const covered = (page: Page): Promise<string | null> =>
  page.evaluate(() => {
    const e = document.activeElement as HTMLElement | null;
    const pane = e?.closest<HTMLElement>('[role="group"][aria-label], [role="region"][aria-label="Editor"]');
    if (!e || !pane || pane === e || getComputedStyle(pane).overflowY !== 'auto') return null;
    const r = e.getBoundingClientRect();
    const p = pane.getBoundingClientRect();
    const head = [...pane.querySelectorAll<HTMLElement>('[data-pane-head]')].filter((h) => h.offsetHeight > 0 && !h.contains(e) && Math.abs(h.getBoundingClientRect().top - p.top) < 2).at(-1);
    const top = head ? head.getBoundingClientRect().bottom : p.top;
    const name = (e.getAttribute('aria-label') ?? e.textContent ?? e.tagName).slice(0, 40);
    if (r.height > p.bottom - top) return null; // taller than the pane: part of it is in view
    if (r.top < top - 1) return `${name}: ${Math.round(top - r.top)}px under the top`;
    return r.bottom > p.bottom + 1 ? `${name}: ${Math.round(r.bottom - p.bottom)}px under the bottom` : null;
  });
