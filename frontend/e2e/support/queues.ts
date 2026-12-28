// Helpers for queues.spec.ts only (ARCH-all-screens S9): the two queue pages, their rows, and what is measured on them.
// The scripted server is the one of the review page (support/domainReview.ts); this file adds the control port's "new requests" and what a row is.
import type { Locator, Page } from '@playwright/test';
import { signInAs, type Persona } from './app.ts';
import { REVIEW_API } from './domainReview.ts';

export const CONTROL = 'http://127.0.0.1:3104';

/** A made-up person of the local sample. */
export type Who = Persona | 'reviewer-security' | 'reviewer-legal' | 'reviewer-data' | 'reviewer-architecture' | 'reviewer-two-domains';

export interface WorkItem {
  id: string;
  reference: string;
  title: string;
  submitterName: string;
  stage: { id: string };
  assignedToMe: boolean;
  assignee?: { oid: string; name: string };
  version: number;
  ageDays: number;
  group: 'needsYou' | 'waiting';
  why: { kind: string; answered?: boolean; body?: string; label?: string };
  since: string;
  domains?: { domain: string; label: string; state: 'signedOff' | 'working' | 'waiting' | 'again' }[];
}

export async function api<T>(path: string, as: Who, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(`${REVIEW_API}${path}`, {
    method: init.method ?? 'GET',
    headers: { 'X-Local-Persona': as, 'content-type': 'application/json' },
    ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
  });
  if (!res.ok) throw new Error(`${init.method ?? 'GET'} ${path} as ${as} answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return (await res.json()) as T;
}

/** The work list as the server gives it, for the coordinator. */
export const workList = (as: Who = 'bea-lin', mine = false): Promise<{ items: WorkItem[]; total: number; truncated?: true }> =>
  api(`/api/queues/itRequest/work${mine ? '?assignedToMe=true' : ''}`, as);

/** New requests, sent by a requester, as the control port makes them. Answers their ids. */
export async function newRequests(n: number): Promise<string[]> {
  const res = await fetch(`${CONTROL}/new?n=${n}`);
  if (!res.ok) throw new Error(`the control port could not make ${n} requests: ${await res.text()}`);
  return (await res.json()) as string[];
}
export async function bulkRequests(n: number): Promise<number> {
  const res = await fetch(`${CONTROL}/bulk?n=${n}`);
  if (!res.ok) throw new Error(`the control port could not make ${n} requests: ${await res.text()}`);
  return ((await res.json()) as string[]).length;
}

/** The version a request is at, for a step done as "somebody else". */
export async function versionOf(id: string): Promise<number> {
  const v = await api<{ version: number }>(`/api/submissions/${id}/workspace`, 'bea-lin'); // the workspace view carries the version at its top
  return v.version;
}

/** Somebody else, in another session, sends a request that has every sign-off to governance. */
export async function otherSendsToGovernance(id: string): Promise<void> {
  await api(`/api/submissions/${id}/transitions`, 'bea-lin', { method: 'POST', body: { transitionId: 'toGovernance', governanceBodyId: 'eac', expectedVersion: await versionOf(id) } });
}

export const QUEUE_SIZES = { phone: [390, 844], narrow: [320, 800], tablet: [768, 1024], edge: [1024, 660], laptop: [1366, 768], desk: [1440, 900] } as const;

/** Signs in, sizes the window, opens a queue page and waits until it has drawn something to read: a row, or the words that say there is none. */
export async function openQueue(page: Page, as: Who, size: readonly [number, number], path = '/'): Promise<void> {
  await page.setViewportSize({ width: size[0], height: size[1] });
  await signInAs(page, as as Persona);
  await page.goto(path);
  await page.getByRole('heading', { level: 1 }).first().waitFor();
  await rows(page).first().waitFor();
  await page.waitForLoadState('networkidle');
}

/** Every row's link, in the order on the page. The board (from 1024 x 660) has `data-queue-link`; the blocks below that are links to a request. */
export const rows = (page: Page): Locator => page.locator('main a[href^="/submissions/"]');

/** The row of one request, by its number. */
export const rowOf = (page: Page, reference: string): Locator => rows(page).filter({ hasText: reference });

/** The words of one row: its link text and the line under it. In the board that line is a sibling of the link, in a block it is inside. */
export async function rowWords(page: Page, reference: string): Promise<{ link: string; under: string; group: string }> {
  return rowOf(page, reference)
    .first()
    .evaluate((a) => {
      const norm = (t: string | null): string => (t ?? '').replace(/\s+/g, ' ').trim();
      const holder = (a.closest('tr, li') ?? a) as HTMLElement;
      const group = norm((a.closest('tbody') ?? a.closest('section'))?.querySelector('h2')?.textContent ?? '');
      const link = (a.querySelector('[data-queue-link]') ? '' : '') + norm(a.textContent);
      // the link holds the number and the title (board) or those and the line under them (block): the title part ends where the line under it begins
      const parts = [...a.children].map((c) => norm(c.textContent));
      const number = parts[0] ?? '';
      const titleText = norm((a.querySelectorAll('span')[1] ?? a.querySelector('span'))?.textContent ?? '');
      const head = `${number} ${titleText}`.trim();
      const full = norm(holder.textContent);
      // the bars carry a sentence for a screen reader at the end of the row: "9 IT domains: ..."
      const rest = full.startsWith(head) ? full.slice(head.length).trim() : full;
      return { link: head || link, under: rest.replace(/\s*\d+ IT domains?: .*$/, '').trim(), group };
    });
}

export interface Rect {
  top: number;
  bottom: number;
  left: number;
  right: number;
  height: number;
  width: number;
}
export const rectOf = (l: Locator): Promise<Rect> =>
  l.evaluate((el) => {
    const b = el.getBoundingClientRect();
    return { top: b.top, bottom: b.bottom, left: b.left, right: b.right, height: b.height, width: b.width };
  });
export const inWindow = (r: Rect, size: readonly [number, number]): boolean => r.top >= -1 && r.left >= -1 && r.bottom <= size[1] + 1 && r.right <= size[0] + 1;

/** Page-wide facts about width: how far the page runs past the window, and which visible things end past it or start before it. */
export async function widthFacts(page: Page): Promise<{ sideways: number; cut: string[] }> {
  return page.evaluate(() => {
    const doc = document.documentElement;
    const w = doc.clientWidth;
    const cut: string[] = [];
    for (const el of document.querySelectorAll('main *, header *, nav *')) {
      const s = getComputedStyle(el);
      if (s.visibility === 'hidden' || s.display === 'none') continue;
      const r = el.getBoundingClientRect();
      if (r.width <= 1 || r.height <= 1) continue; // the screen-reader-only parts are 1 px
      if (!(el.textContent ?? '').trim() && el.tagName !== 'BUTTON' && el.tagName !== 'A') continue;
      // the parts that scroll inside a box of their own are not "cut off": the box is what must be inside the window
      let clipped = false;
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const ps = getComputedStyle(p);
        if (/(auto|scroll|hidden|clip)/.test(ps.overflowX) && p.getBoundingClientRect().right <= w + 1) {
          clipped = true;
          break;
        }
      }
      if (clipped) continue;
      if (r.right > w + 1 || r.left < -1) cut.push(`${el.tagName.toLowerCase()} "${(el.textContent ?? '').trim().slice(0, 30)}" ${Math.round(r.left)}..${Math.round(r.right)} (window ${w})`);
    }
    return { sideways: Math.max(0, doc.scrollWidth - w, document.body.scrollWidth - w), cut: cut.slice(0, 5) };
  });
}

/** Whether the element with focus can be seen to have it: a drawn outline, or a ring. Measured on the focused element itself. */
export async function focusRing(page: Page): Promise<{ tag: string; text: string; outlineWidth: number; outlineStyle: string; focusVisible: boolean }> {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return { tag: 'body', text: '', outlineWidth: 0, outlineStyle: 'none', focusVisible: false };
    const s = getComputedStyle(el);
    const ring = s.outlineStyle !== 'none' ? parseFloat(s.outlineWidth) : 0;
    // Fluent buttons draw their ring with a box-shadow or a pseudo-element on :focus-visible: count either.
    const after = getComputedStyle(el, '::after');
    const afterRing = after.content !== 'none' && ((parseFloat(after.borderTopWidth) > 0 && after.borderTopStyle !== 'none') || after.boxShadow !== 'none') ? 2 : 0;
    const shadow = s.boxShadow !== 'none' ? 1 : afterRing;
    return { tag: el.tagName.toLowerCase(), text: (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40), outlineWidth: Math.max(ring, shadow), outlineStyle: s.outlineStyle, focusVisible: el.matches(':focus-visible') };
  });
}

/** Everything the browser keeps for this page: storage, cookies and the history entry. Searched for typed titles. */
export async function keptByBrowser(page: Page): Promise<string> {
  const inPage = await page.evaluate(async () => {
    const dump = (s: Storage): string => JSON.stringify(Object.fromEntries(Object.entries(s)));
    const idb = 'databases' in indexedDB ? JSON.stringify(await indexedDB.databases()) : '';
    return [dump(localStorage), dump(sessionStorage), JSON.stringify(history.state ?? null), idb, document.title, location.href].join('\n');
  });
  const cookies = JSON.stringify(await page.context().cookies());
  return `${inPage}\n${cookies}`;
}

/** Records every animation the page runs, from now on: what it is, what it moves, and how long it is meant to take. Read with `animationsSeen`. */
export async function watchAnimations(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { __seen: Record<string, unknown>[]; __watch?: number };
    w.__seen = [];
    const known = new Set<Animation>();
    const look = (): void => {
      for (const a of document.getAnimations()) {
        if (known.has(a)) continue;
        known.add(a);
        const t = a.effect?.getTiming();
        const target = (a.effect as KeyframeEffect | null)?.target as Element | null;
        const pseudo = (a.effect as KeyframeEffect | null)?.pseudoElement ?? '';
        const frames = ((a.effect as KeyframeEffect | null)?.getKeyframes() ?? []) as Record<string, unknown>[];
        const props = [...new Set(frames.flatMap((f) => Object.keys(f).filter((k) => !['offset', 'easing', 'composite', 'computedOffset'].includes(k))))];
        const holder = target?.closest('tr, li, a, h1, h2, h3, button, [role=status], [role=group], dialog, details') ?? target;
        w.__seen.push({
          kind: a.constructor.name,
          name: (a as CSSAnimation).animationName ?? (a as CSSTransition).transitionProperty ?? '',
          pseudo,
          target: target ? `${target.tagName.toLowerCase()}${target.id ? `#${target.id}` : ''}` : '',
          inside: holder ? `${holder.tagName.toLowerCase()}:${(holder.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 28)}` : '',
          props: props.join(','),
          ms: Number(t?.duration ?? 0) + Number(t?.delay ?? 0),
          bg: target ? getComputedStyle(target).backgroundColor : '',
        });
      }
    };
    const loop = (): void => {
      look();
      w.__watch = requestAnimationFrame(loop);
    };
    loop();
  });
}
export const animationsSeen = (page: Page): Promise<{ kind: string; name: string; pseudo: string; target: string; inside: string; props: string; ms: number; bg: string }[]> =>
  page.evaluate(() => (window as unknown as { __seen: never[] }).__seen);

/** Animations running right now, after a frame has passed (they are only created once the next frame is drawn). */
export async function runningNow(page: Page): Promise<number> {
  return page.evaluate(() => new Promise<number>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(document.getAnimations().length + (('activeViewTransition' in document && (document as unknown as { activeViewTransition: unknown }).activeViewTransition) ? 1 : 0))))));
}

/**
 * The built app, as people use it: `vite build --mode hosted` (the production bundle of the hosted test site) served as plain files, with the
 * site's door (`/access/*`) answering "signed in". The calls to `/api/` are sent to the scripted server by `useReviewApi`, as for the dev server.
 * Built once per run into `frontend/dist-hosted` (ignored by git), unless `REBUILD=0` and the folder exists.
 */
export async function serveBuilt(port = 5175): Promise<{ url: string; stop: () => Promise<void>; buildMs: number }> {
  const { execFileSync } = await import('node:child_process');
  const { createServer } = await import('node:http');
  const { existsSync, readFileSync, statSync } = await import('node:fs');
  const { extname, join, normalize } = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const out = join(root, 'dist-hosted');
  const t0 = Date.now();
  if (process.env.REBUILD !== '0' || !existsSync(out)) execFileSync('npx', ['vite', 'build', '--mode', 'hosted'], { cwd: root, stdio: 'ignore' });
  const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png' };
  const server = createServer((req, res) => {
    const path = decodeURIComponent((req.url ?? '/').split('?')[0]!);
    if (path.startsWith('/access/session')) {
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ signedIn: true, username: 'tester', expiresAt: new Date(Date.now() + 36e5).toISOString() }));
      return;
    }
    let file = join(out, normalize(path));
    if (!file.startsWith(out) || !existsSync(file) || statSync(file).isDirectory()) file = join(out, 'index.html');
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
  });
  await new Promise<void>((r) => server.listen(port, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${port}`, buildMs: Date.now() - t0, stop: () => new Promise<void>((r) => server.close(() => r())) };
}
