// Helpers for domainReview.spec.ts only (ARCH-evidence-desk T19): the scripted server, how the browser reaches it, and the measurements.
import { spawn, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import type { BrowserContext, Locator, Page } from '@playwright/test';
import { signInAs, type Persona } from './app.ts';

export const REVIEW_API = 'http://127.0.0.1:3103';
const CONTROL = 'http://127.0.0.1:3104';
const FRONTEND = fileURLToPath(new URL('../..', import.meta.url));

/** The one reviewer of each IT domain (made-up people of the local sample). */
export const REVIEWERS = {
  security: 'reviewer-security',
  compliance: 'reviewer-compliance',
  legal: 'reviewer-legal',
  architecture: 'reviewer-architecture',
  data: 'reviewer-data',
  applications: 'reviewer-applications-portfolio',
  innovation: 'reviewer-innovation',
  ai: 'reviewer-ai',
  projectManagement: 'reviewer-project-management',
} as const;
export type Domain = keyof typeof REVIEWERS;
export const DOMAINS = Object.keys(REVIEWERS) as Domain[];

/** The scripted server (backend/test/browser/domainReviewServer.ts) as a child process of this test run; stopped when the run ends. */
export async function startReviewApi(): Promise<() => void> {
  const child: ChildProcess = spawn('node', ['--import', 'tsx', '../backend/test/browser/domainReviewServer.ts'], {
    cwd: FRONTEND,
    env: { ...process.env, DOMAIN_REVIEW_API_PORT: '3103', DOMAIN_REVIEW_CONTROL_PORT: '3104' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('the scripted review server did not start in 60 s')), 60_000);
    child.stdout?.on('data', (d: Buffer) => {
      if (d.toString().includes('domain-review api ready')) {
        clearTimeout(timer);
        resolve();
      }
    });
    child.stderr?.on('data', (d: Buffer) => process.stderr.write(d));
    child.once('exit', (code) => reject(new Error(`the scripted review server stopped with code ${code}`)));
  });
  return () => {
    child.removeAllListeners('exit');
    child.kill('SIGTERM');
  };
}

/** What the scripted model answers next: `brief` (a brief only), `answer` (one drafted answer only), `both`, or `fail`. */
export async function scriptAi(mode: 'brief' | 'answer' | 'both' | 'fail'): Promise<void> {
  const res = await fetch(`${CONTROL}/mode?m=${mode}`);
  if ((await res.text()) !== mode) throw new Error(`the scripted model did not switch to "${mode}"`);
}

/** Switches the sample's AI switch (the same one the Test controls page has). `unavailable` is "AI off". */
export async function setAiSwitch(value: 'normal' | 'unavailable'): Promise<void> {
  const res = await fetch(`${REVIEW_API}/api/local/controls`, { method: 'PUT', headers: { 'X-Local-Persona': 'ada-park', 'content-type': 'application/json' }, body: JSON.stringify({ switch: 'ai', value }) });
  if (!res.ok) throw new Error(`could not set the AI switch: ${res.status} ${await res.text()}`);
}

async function api<T>(path: string, as: string): Promise<T> {
  const res = await fetch(`${REVIEW_API}${path}`, { headers: { 'X-Local-Persona': as } });
  if (!res.ok) throw new Error(`GET ${path} as ${as} answered ${res.status}`);
  return (await res.json()) as T;
}

/** The id of a sample request in one domain's queue, by reference (ITR-2026-0001 is the Medication robot, in all nine domains; ITR-2026-0009 has Security added by AI). */
export async function requestId(domain: Domain, reference: string): Promise<string> {
  const q = await api<{ items: { id: string; reference: string }[] }>(`/api/queues/itRequest/domains/${domain}`, 'ada-park');
  const hit = q.items.find((i) => i.reference === reference);
  if (!hit) throw new Error(`${reference} is not in the ${domain} queue of the sample data`);
  return hit.id;
}

/** Sends the page's /api calls to the scripted server (the browser tests' own Vite proxies to the classic sample server). */
export async function useReviewApi(context: BrowserContext): Promise<void> {
  await context.route((url) => url.pathname.startsWith('/api/'), (route) => {
    const u = new URL(route.request().url());
    return route.continue({ url: `${REVIEW_API}${u.pathname}${u.search}` });
  });
}

export const VIEWS = { phone: [390, 844], narrow: [320, 800], tablet: [768, 1024], laptop: [1366, 768], desk: [1440, 900], edge: [1024, 660], oneUnder: [1024, 659] } as const;

/** Signs in as a person, sizes the window, opens one request's page for one domain and waits until it has drawn. */
export async function openReview(page: Page, domain: Domain, id: string, size: readonly [number, number] = VIEWS.laptop): Promise<void> {
  await page.setViewportSize({ width: size[0], height: size[1] });
  await signInAs(page, REVIEWERS[domain] as Persona);
  await page.goto(`/submissions/${id}/domains/${domain}`);
  await page.getByRole('heading', { level: 1 }).waitFor();
  // the sign-off button is drawn with the page; the work pane's first question comes with the door overview, a moment later
  await page.getByRole('button', { name: /^Sign off for / }).waitFor();
  await page.locator('[data-pane-body]').nth(1).locator('[data-question-id]').first().waitFor();
  await page.waitForLoadState('networkidle');
}

export interface Rect {
  top: number;
  bottom: number;
  left: number;
  right: number;
  height: number;
  width: number;
}
export const rectOf = async (l: Locator): Promise<Rect> =>
  l.evaluate((el) => {
    const b = el.getBoundingClientRect();
    return { top: b.top, bottom: b.bottom, left: b.left, right: b.right, height: b.height, width: b.width };
  });

export const requestPane = (page: Page): Locator => page.locator('[data-pane-body]').nth(0);
export const workPane = (page: Page): Locator => page.locator('[data-pane-body]').nth(1);
export const footer = (page: Page): Locator => page.locator('[data-pane-footer]');

/** Is `inner` completely inside `outer`? (the 1 px is rounding) */
export const inside = (inner: Rect, outer: Rect): boolean => inner.top >= outer.top - 1 && inner.bottom <= outer.bottom + 1 && inner.left >= outer.left - 1 && inner.right <= outer.right + 1;

/** The first required question that has no answer, in the work pane: its label, its whole box, and for a choice its first option. */
export async function firstQuestion(page: Page): Promise<{ id: string; label: Rect; box: Rect; firstOption: Rect | null; pane: Rect; caption: Rect | null; boxIsText: boolean }> {
  return page.evaluate(() => {
    const R = (e: Element | Range): Rect => {
      const b = e.getBoundingClientRect();
      return { top: b.top, bottom: b.bottom, left: b.left, right: b.right, height: b.height, width: b.width };
    };
    const work = document.querySelectorAll('[data-pane-body]')[1]!;
    const q = [...work.querySelectorAll<HTMLElement>('[data-question-id]')].find((e) => /\(required\)/.test(e.textContent ?? ''))!;
    const label = q.querySelector('label, legend, [id$="label"]')!;
    const control = q.querySelector('textarea, input:not([type=radio]):not([type=checkbox]), [role="radiogroup"], [role="group"], select')!;
    const option = q.querySelector('input[type=radio], input[type=checkbox]');
    // the sentence sits inside a longer line ("Saved when you leave the box. ... Do not enter patient details."), so its own words are measured
    const PHRASE = 'Do not enter patient details.';
    let caption: Element | Range | undefined;
    const walker = document.createTreeWalker(q, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n && !caption; n = walker.nextNode()) {
      const at = (n.textContent ?? '').indexOf(PHRASE);
      if (at < 0 || !n.parentElement || getComputedStyle(n.parentElement).visibility === 'hidden') continue;
      const range = document.createRange();
      range.setStart(n, at);
      range.setEnd(n, at + PHRASE.length);
      if (range.getBoundingClientRect().height > 0) caption = range;
    }
    const boxIsText = control.tagName === 'TEXTAREA' || control.tagName === 'INPUT';
    return { id: q.dataset['questionId']!, label: R(label), box: R(control), firstOption: option ? R(option) : null, pane: R(work), caption: caption ? R(caption) : null, boxIsText };
  });
}

/** How many borders surround an element, itself included, up to the work pane: an ancestor counts when it draws a line on any side. */
export async function borderCount(el: Locator): Promise<number> {
  return el.evaluate((node) => {
    let n = 0;
    for (let e: Element | null = node; e && !e.hasAttribute('data-pane-body'); e = e.parentElement) {
      const s = getComputedStyle(e);
      const drawn = (['Top', 'Right', 'Bottom', 'Left'] as const).some((side) => s.getPropertyValue(`border-${side.toLowerCase()}-style`) !== 'none' && parseFloat(s.getPropertyValue(`border-${side.toLowerCase()}-width`)) > 0 && !/rgba\(\d+, \d+, \d+, 0\)|transparent/.test(s.getPropertyValue(`border-${side.toLowerCase()}-color`)));
      if (drawn) n += 1;
    }
    return n;
  });
}

/** Every visible element's background colour that is a yellow (hue 40 to 65, clearly coloured, not transparent), other than inside <mark>. */
export async function yellowFills(page: Page): Promise<{ where: string; color: string }[]> {
  return page.evaluate(() => {
    const out: { where: string; color: string }[] = [];
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || (r.bottom < 0 || r.top > innerHeight)) continue;
      const s = getComputedStyle(el);
      if (s.visibility === 'hidden' || s.display === 'none') continue;
      const m = s.backgroundColor.match(/rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?\)/);
      if (!m) continue;
      const [r8, g8, b8] = [Number(m[1]) / 255, Number(m[2]) / 255, Number(m[3]) / 255];
      const a = m[4] === undefined ? 1 : Number(m[4]);
      if (a < 0.05) continue;
      const max = Math.max(r8, g8, b8);
      const min = Math.min(r8, g8, b8);
      const d = max - min;
      if (d < 0.08) continue; // grey or white
      const h = max === r8 ? ((g8 - b8) / d) % 6 : max === g8 ? (b8 - r8) / d + 2 : (r8 - g8) / d + 4;
      const hue = (h * 60 + 360) % 360;
      if (hue >= 40 && hue <= 65) out.push({ where: `${el.tagName.toLowerCase()}${el.className ? '.' + String(el.className).split(' ')[0] : ''} "${(el.textContent ?? '').trim().slice(0, 30)}"`, color: s.backgroundColor });
    }
    return out;
  });
}

/** A rectangle as "top..bottom" for a failure message. */
export const span = (r: Rect): string => `${Math.round(r.top)}..${Math.round(r.bottom)}`;
