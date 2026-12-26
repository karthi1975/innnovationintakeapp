// Shared by the Home and request page checks (home*.spec.ts, request*.spec.ts): requests made and moved by staff through the scripted server,
// what the requester reads, and the page measures. Nothing here asserts anything about the page, except `shapeOf`, which only reads.
// Server and clock: support/coordinator.ts. Control port: backend/test/browser/domainReviewServer.ts (`/make`, `/sign`, `/gov`, `/decide`).
import { expect, type Locator, type Page } from '@playwright/test';
import { axeCounts } from './measure.ts';
import { post, redButtons, signIn, ws } from './coordinator.ts';
import { CONTROL, api } from './queues.ts';


export { freshServer, hooks, note } from './coordinator.ts';

/** The five widths of S24. */
export const FIVE = [
  [320, 800],
  [390, 844],
  [768, 1024],
  [1024, 768],
  [1440, 900],
] as const;
export const DESK = [1440, 900] as const;

export const ALL_NINE = ['security', 'compliance', 'legal', 'architecture', 'data', 'applications', 'innovation', 'ai', 'projectManagement'] as const;
/** What the coordinator adds to get 1, 6 and 9 IT domains (a request that adds five is routed to six: Project Management comes by itself). */
export const SETS = { one: ['security'], six: ['security', 'compliance', 'legal', 'data', 'ai'], nine: [...ALL_NINE] } as const;
export const LONG_TITLE = 'Shared screens on every ward corridor so nurses, doctors and clerks can all read one whiteboard together';

const control = async (path: string): Promise<string[]> => {
  const res = await fetch(`${CONTROL}${path}`);
  if (!res.ok) throw new Error(`the control port answered ${res.status} to ${path}: ${await res.text()}`);
  return (await res.json()) as string[];
};
const q = (o: Record<string, string>): string => new URLSearchParams(o).toString();

/** A request of Jamie Doe's, sent (with the intake coordinator) or, with `draft`, not sent. */
export const make = async (title: string, draft = false): Promise<string> => (await control(`/make?${q({ title, ...(draft ? { draft: '1' } : {}) })}`))[0]!;
export const sign = (id: string, domain: string, comment = 'Made up sign-off.'): Promise<string[]> => control(`/sign?${q({ id, domain, comment })}`);
export const toGovernance = (id: string, body = 'eac'): Promise<string[]> => control(`/gov?${q({ id, body })}`);
export const decide = (id: string, outcome = 'approved'): Promise<string[]> => control(`/decide?${q({ id, outcome })}`);

/** The coordinator asks these domains and sends the request to them (no domain: it stays with the coordinator). */
export async function inReview(id: string, domains: readonly string[]): Promise<void> {
  if (domains.length > 0) await post(`/api/submissions/${id}/routing/add`, 'bea-lin', { domains, reason: 'Made up for the check.', expectedVersion: (await ws(id)).version });
  await post(`/api/submissions/${id}/transitions`, 'bea-lin', { transitionId: 'sendToDomains', expectedVersion: (await ws(id)).version });
}
export async function ask(id: string, message = 'Which units would use it, and who reads the result?'): Promise<void> {
  await post(`/api/submissions/${id}/transitions`, 'bea-lin', { transitionId: 'requestInfo', reason: message, askedQuestionIds: ['basics.beneficiaries'], expectedVersion: (await ws(id)).version });
}
export async function reopen(id: string): Promise<void> {
  await post(`/api/submissions/${id}/transitions`, 'ada-park', { transitionId: 'reopen', reason: 'Reopened for the check.', expectedVersion: (await ws(id)).version });
}
/** The requester's own view of the list: what Home reads. */
export const mine = (as = 'jamie-doe'): Promise<{ items: { id: string; title: string; stage: { id: string }; progress?: Record<string, number>; governanceBody?: string }[]; cursor?: string }> =>
  api('/api/submissions?limit=50', as as never);

// ── the pages ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
export const squash = (s: string): string => s.replace(/\s+/g, ' ').trim();

export async function asRequester(page: Page, path: string, size: readonly [number, number] = DESK, who = 'jamie-doe'): Promise<void> {
  await page.setViewportSize({ width: size[0], height: size[1] });
  await signIn(page, who as never);
  await page.goto(path);
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 15_000 });
}
export const openHome = (page: Page, size: readonly [number, number] = DESK, who = 'jamie-doe'): Promise<void> => asRequester(page, '/home', size, who);
export async function openRequest(page: Page, id: string, size: readonly [number, number] = DESK, who = 'jamie-doe'): Promise<void> {
  await asRequester(page, `/submissions/${id}`, size, who);
  await expect(page.locator('main p strong').first()).toBeVisible({ timeout: 15_000 });
}

/** One row on Home, found by its title. */
export const rowOf = (page: Page, title: string): Locator => page.locator('main li').filter({ hasText: title }).first();
export const homeLine = async (page: Page, title: string): Promise<string> => squash(await rowOf(page, title).locator('p').nth(1).innerText());
/** The bars of a row as the numbers drawn (signed off, working, waiting, again), and the sentence that names them. */
export async function barsOf(row: Locator): Promise<{ drawn: Record<string, number>; sentence: string | null }> {
  const svg = row.locator('svg[role="img"]').first();
  if ((await svg.count()) === 0) return { drawn: {}, sentence: null };
  const drawn = await svg.evaluate((el) => {
    const n: Record<string, number> = {};
    for (const g of el.querySelectorAll('g[data-state]')) n[g.getAttribute('data-state')!] = (n[g.getAttribute('data-state')!] ?? 0) + 1;
    return n;
  });
  return { drawn, sentence: await svg.getAttribute('aria-label') };
}
/** The line of the request page ("<where it is>. <what is next>") and what its picture says for each domain. */
export const requestLine = async (page: Page): Promise<string> => squash(await page.locator('main p').filter({ has: page.locator('strong') }).first().innerText());
export async function lanesOf(page: Page): Promise<{ rows: { name: string; words: string }[]; counts: Record<string, number> }> {
  const items = page.getByRole('list', { name: 'IT domains' }).getByRole('listitem');
  const n = await items.count();
  const rows: { name: string; words: string }[] = [];
  for (let i = 0; i < n; i++) {
    const t = (await items.nth(i).innerText()).split('\n').map(squash).filter(Boolean);
    rows.push({ name: t[0]!, words: t[1] ?? '' });
  }
  const counts: Record<string, number> = {};
  for (const r of rows) {
    const k = /^Signed off/.test(r.words) ? 'signedOff' : /^Working/.test(r.words) ? 'working' : /^Needs another/.test(r.words) ? 'again' : 'waiting';
    counts[k] = (counts[k] ?? 0) + 1;
  }
  return { rows, counts };
}

/** Anything cut off: a visible button or link that sticks out of the window sideways, or out of a box that clips it. */
export async function cutOff(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    for (const e of document.querySelectorAll<HTMLElement>('main button, main a[href], header button, header a[href]')) {
      const r = e.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const name = (e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0, 40);
      if (r.left < -1 || r.right > innerWidth + 1) out.push(`${name}: outside the window (${Math.round(r.left)}..${Math.round(r.right)} of ${innerWidth})`);
      for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
        const s = getComputedStyle(p);
        if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
        const c = p.getBoundingClientRect();
        if (r.right > c.right + 1 || r.left < c.left - 1) {
          out.push(`${name}: cut by ${p.tagName.toLowerCase()}`);
          break;
        }
      }
    }
    return out;
  });
}

export interface Shape {
  axe: number;
  axeRules: Record<string, number>;
  sidewaysPx: number;
  red: string[];
  cut: string[];
}
/** What S24 asks of a page in one look: axe failures, sideways scroll, the red buttons, anything cut off. */
export async function shapeOf(page: Page): Promise<Shape> {
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
  const a = await axeCounts(page);
  const sidewaysPx = await page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth, document.body.scrollWidth - document.documentElement.clientWidth));
  return { axe: a.contrast + a.otherAxe, axeRules: { ...(a.contrast ? { 'color-contrast': a.contrast } : {}), ...a.otherRules }, sidewaysPx, red: await redButtons(page), cut: await cutOff(page) };
}
export const squareOne = (s: Shape): string[] => [...(s.axe ? [`axe ${JSON.stringify(s.axeRules)}`] : []), ...(s.sidewaysPx ? [`sideways scroll ${s.sidewaysPx}px`] : []), ...(s.red.length > 1 ? [`red buttons: ${s.red.join(' | ')}`] : []), ...s.cut];

/** The requests of the look checks: each state the two pages can be in, made once on the scripted server. Titles are made-up words. */
export async function scenarios(): Promise<Record<string, string>> {
  const ids: Record<string, string> = {};
  const withDomains = async (name: string, title: string, domains: readonly string[], signed: readonly string[] = []): Promise<string> => {
    const id = await make(title);
    await inReview(id, domains);
    for (const d of signed) await sign(id, d, `${d} says it is fine, in words a requester can read.`);
    ids[name] = id;
    return id;
  };
  ids['draft'] = await make('Draft of a ward whiteboard request', true);
  ids['zero'] = await make('Sent and not yet with any IT domain');
  await withDomains('one', 'One IT domain only, not signed', SETS.one);
  await withDomains('six', 'Six IT domains, three signed', SETS.six, ['security', 'compliance', 'legal']);
  await withDomains('nine', 'Nine IT domains, four signed', SETS.nine, ['security', 'legal', 'data', 'ai']);
  const long = await withDomains('long', LONG_TITLE, SETS.nine, [...ALL_NINE]);
  await toGovernance(long, 'eac');
  ids['asked'] = await make('Asked for more information');
  await ask(ids['asked']!);
  const decided = await withDomains('decided', 'Decided request with one IT domain', SETS.one, ['security']);
  await toGovernance(decided, 'eac');
  await decide(decided, 'approved');
  const again = await withDomains('reopened', 'Reopened request with one IT domain', SETS.one, ['security']);
  await toGovernance(again, 'eac');
  await decide(again, 'approved');
  await reopen(again);
  return ids;
}
export const LONG_BODY = 'The Enterprise Architecture and Clinical Applications Governance Council of the University Health Care System';
/** Makes every governance body in what the requester reads a long name (the sample bodies are short), for the pages that say it. */
export async function longBody(page: Page): Promise<void> {
  await page.route((u) => u.pathname.startsWith('/api/submissions'), async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    const u = new URL(route.request().url());
    const res = await route.fetch({ url: `http://127.0.0.1:3103${u.pathname}${u.search}` });
    const body = (await res.text()).replace(/"EAC"/g, JSON.stringify(LONG_BODY));
    return route.fulfill({ response: res, body });
  });
}
/** `n` more requests of Jamie Doe's, all sent. */
export async function bulk(n: number): Promise<void> {
  await control(`/bulk?n=${n}`);
}

/** Today as the pages say it (the browsers of these checks run in UTC, en-US): "December 25". The date is read when it is needed, so a run across midnight stays right. */
export const todayShort = (): string => new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' }).format(new Date());
