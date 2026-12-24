// Shared by the coordinator page checks (coordinator.*.spec.ts): the words the page says (ONE place, the polishing may change them), the
// server with sample data, the requests the checks make, and what they read back. Nothing here asserts anything about the page.
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { REVIEW_API, startReviewApi, useReviewApi } from './domainReview.ts';
import { QUEUE_SIZES as SIZES, CONTROL, api, workList, type Who } from './queues.ts';

export { SIZES };

export const W = {
  back: /^‹ Work queue/,
  details: 'Details',
  assign: /^Assign to me/,
  foot: '[data-pane-footer]',
  sendToDomains: 'Send to domain review',
  sendToGovernance: 'Send to governance',
  record: /^Record decision/,
  ask: 'Request more information…',
  disqualify: 'Disqualify…',
  undoOpen: /^Undo\b.*…$/,
  backToCoordinator: /^Back to the intake coordinator/,
  governanceLink: 'Sign-offs and governance',
  moveVersion: /^Move to another version/,
  exportPdf: /^Export to PDF/,
  writeReasonFirst: 'Write a reason first.',
  cancel: 'Cancel',
  keptHeading: 'The answer and the text disagree',
  keepNo: 'Keep No',
  addLegal: /^Add Legal…$/,
  doorsFold: /What the IT domains need/,
  workOn: (d: string) => `Work on ${d} questions`,
  waive: /Waive/,
  notAvailable: 'This page is not available to you.',
  changed: /This request changed/,
  notSaved: /not saved/i,
  leaveStay: /^Stay/i,
  chip: (d: string) => new RegExp(`^${d}$`),
  reasonBox: /Why should .* review it\?/,
  flagSays: (d: string) => `${d} says it is not for them`,
};


// ── what is measured is written down ──────────────────────────────────────────────────────────────────────────────────────────────────
const measured: Record<string, unknown[]> = {};
export function note(check: number | string, what: string, value: unknown): void {
  console.log(`check ${check}: ${what} = ${JSON.stringify(value)}`);
  (measured[String(check)] ??= []).push({ what, value });
}

// ── a server of its own for each group of tests that changes data ─────────────────────────────────────────────────────────────────────
let stopApi: () => void = () => undefined;
export async function freshServer(): Promise<void> {
  stopApi();
  for (let i = 0; i < 100; i++) {
    const up = await fetch(`${REVIEW_API}/api/local/personas`).then(() => true, () => false);
    if (!up) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  stopApi = await startReviewApi();
}
/** Call once at the top of each spec file: the scripted API for every page, the notes written out, the server stopped at the end. */
export function hooks(file: string): void {
  test.afterAll(() => {
    const dir = fileURLToPath(new URL('../.artifacts/', import.meta.url));
    mkdirSync(dir, { recursive: true });
    writeFileSync(`${dir}coordinator-${file}-measurements.json`, `${JSON.stringify(measured, null, 2)}\n`);
  });
  test.afterAll(() => stopApi());
  test.beforeEach(async ({ context }) => {
    await useReviewApi(context);
  });
  test.describe.configure({ timeout: 120_000 });
}

// ── small helpers ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
export interface Ws {
  version: number;
  stage: string;
  undo?: { available: boolean };
  routing: { routedDomains: string[]; rows: { domain: string; label?: string; routed: boolean; reason: string; override?: { reason: string } }[] };
  misrouteFlags: { id: string; domain: string; status?: string; state?: string }[];
}
export const ws = async (id: string, as: Who = 'bea-lin'): Promise<Ws> => {
  const w = await api<Omit<Ws, 'stage'> & { stage: string | { id: string } }>(`/api/submissions/${id}/workspace`, as);
  return { ...w, stage: typeof w.stage === 'string' ? w.stage : w.stage.id };
};
export const post = (path: string, as: Who, body: unknown): Promise<unknown> => api(path, as, { method: 'POST', body });
export const history = async (id: string): Promise<{ action: string; reason?: string; toStage?: string; actor?: { name: string } }[]> =>
  (await api<{ items: { action: string; reason?: string; toStage?: string; actor?: { name: string } }[] }>(`/api/submissions/${id}/history`, 'bea-lin')).items;

/** A request just sent by a requester (so with the intake coordinator), with the checks it kept. */
export async function fresh(kept = false): Promise<string> {
  const res = await fetch(`${CONTROL}/new?n=1${kept ? '&kept=1' : ''}`);
  const id = ((await res.json()) as string[])[0]!;
  // the server's own late events (the scripted AI reads a new request) land within a second or two; a step taken before them cannot be undone
  let last = -1;
  let stableSince = Date.now();
  for (const start = Date.now(); Date.now() - start < 8000 && Date.now() - stableSince < 1500; await new Promise((r) => setTimeout(r, 250))) {
    const n = (await history(id)).length;
    if (n !== last) {
      last = n;
      stableSince = Date.now();
    }
  }
  return id;
}
/** A fresh request in domain review with Security and Legal asked, as the coordinator did it (through the API). */
export async function inDomainReview(domains: string[] = ['security', 'legal']): Promise<string> {
  const id = await fresh();
  await post(`/api/submissions/${id}/routing/add`, 'bea-lin', { domains, reason: 'Made up for the check.', expectedVersion: (await ws(id)).version });
  await post(`/api/submissions/${id}/transitions`, 'bea-lin', { transitionId: 'sendToDomains', expectedVersion: (await ws(id)).version });
  return id;
}
export const idOf = async (reference: string): Promise<string> => (await workList()).items.find((i) => i.reference === reference)!.id;

export async function signIn(page: Page, who: Who): Promise<void> {
  await page.addInitScript((x) => sessionStorage.setItem('intake.mock.personaId', x), who);
}
export async function open(page: Page, id: string, who: Who = 'bea-lin', size: readonly [number, number] = SIZES.laptop): Promise<void> {
  await page.setViewportSize({ width: size[0], height: size[1] });
  await signIn(page, who);
  await page.goto(`/submissions/${id}/workspace`);
  await expect(page.locator(W.foot)).toBeVisible();
  await expect(page.getByRole('link', { name: W.back })).toBeVisible();
}
export const foot = (page: Page): Locator => page.locator(W.foot);
export const workPane = (page: Page): Locator => page.locator('[data-pane-body]').nth(1);
export const leftPane = (page: Page): Locator => page.locator('[data-pane-body]').nth(0);
export const footText = async (page: Page): Promise<string> => (await foot(page).innerText()).replace(/\s+/g, ' ').trim();

/** The red (strong) buttons in view now: filled, not grey. */
export async function redButtons(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll('button, a')]
      .filter((e) => {
        const r = e.getBoundingClientRect();
        if (r.width === 0 || r.height === 0 || e.closest('header, nav, [data-mock-banner]')) return false;
        const m = /rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)/.exec(getComputedStyle(e).backgroundColor);
        if (!m || (m[4] !== undefined && Number(m[4]) === 0)) return false;
        const [r1, g, b] = [Number(m[1]), Number(m[2]), Number(m[3])];
        return r1 > 120 && r1 - Math.max(g, b) > 60; // red
      })
      .map((e) => (e.textContent ?? '').trim()),
  );
}
export const doneNote = (page: Page): Locator => page.locator('main').getByText(/: done\.$|^Added |^Kept |^Removed /).first();
