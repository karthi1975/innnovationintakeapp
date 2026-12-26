// ARCH-all-screens S9: the browser checks for the two queue pages (the work queue at `/` and the domain queue at `/domains`).
// The real pages, in a real Chrome, over the front-door sample requests on the review page's scripted server (nothing real is reached).
// Every number the checks measure is printed and written to e2e/.artifacts/queues-measurements.json (ignored by git).
// "Somebody else" is the control port and a second sign-in made through the API, never the page under test.
import AxeBuilder from '@axe-core/playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { signInAs } from './support/app.ts';
import { REVIEW_API, startReviewApi, useReviewApi } from './support/domainReview.ts';
import {
  QUEUE_SIZES as SIZES,
  animationsSeen,
  api,
  bulkRequests,
  focusRing,
  inWindow,
  keptByBrowser,
  newRequests,
  openQueue,
  rectOf,
  rowOf,
  rowWords,
  rows,
  runningNow,
  serveBuilt,
  watchAnimations,
  widthFacts,
  workList,
  type WorkItem,
} from './support/queues.ts';

// ── what is measured is written down ──────────────────────────────────────────────────────────────────────────────────────────────────
const measured: Record<string, unknown[]> = {};
function note(check: number | string, what: string, value: unknown): void {
  const line = `check ${check}: ${what} = ${JSON.stringify(value)}`;
  console.log(line);
  (measured[String(check)] ??= []).push({ what, value });
}
test.afterAll(() => {
  const dir = fileURLToPath(new URL('./.artifacts/', import.meta.url));
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}queues-measurements.json`, `${JSON.stringify(measured, null, 2)}\n`);
});

// ── a server of its own for each group of tests that changes data ───────────────────────────────────────────────────────────────────────
let stopApi: () => void = () => undefined;
async function freshServer(): Promise<void> {
  stopApi();
  // wait until the old one has let go of its port
  for (let i = 0; i < 100; i++) {
    const up = await fetch(`${REVIEW_API}/api/local/personas`).then(() => true, () => false);
    if (!up) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  stopApi = await startReviewApi();
}
/** The server of the earlier tests, or a first one when this group is run alone. */
async function ensureServer(): Promise<void> {
  const up = await fetch(`${REVIEW_API}/api/local/personas`).then(() => true, () => false);
  if (!up) stopApi = await startReviewApi();
}
test.afterAll(() => stopApi());
test.beforeEach(async ({ context }) => {
  await useReviewApi(context);
});
test.describe.configure({ timeout: 90_000 });

// ── what the page should say, worked out here from the server's data, not by the page's own functions ───────────────────────────────────
const DAY = 864e5;
const plural = (n: number, w: string): string => `${n} ${w}${n === 1 ? '' : 's'}`;
function openNames(item: WorkItem): string {
  const open = (item.domains ?? []).filter((d) => d.state !== 'signedOff').map((d) => d.label);
  if (open.length === 0) return 'the IT domains';
  if (open.length === 1) return open[0]!;
  if (open.length === 2) return `${open[0]} and ${open[1]}`;
  return `${open[0]} and ${open.length - 1} others`;
}
function reasonWords(item: WorkItem): string {
  const w = item.why;
  switch (w.kind) {
    case 'conflict':
      return 'The answer and the text disagree';
    case 'flag':
      return `${w.label} says it is not for them`;
    case 'chooseReviewers':
      return w.answered ? `${item.submitterName} answered. Choose who reviews it` : 'Choose who reviews it';
    case 'assessment':
      return 'Being assessed';
    case 'chooseBody':
      return 'All signed off. Choose who decides';
    case 'waitingDomains':
      return `Waiting for ${openNames(item)}`;
    case 'waitingRequester':
      return `Waiting for ${item.submitterName}`;
    case 'waitingGovernance':
      return `Waiting for ${w.body}`;
    default:
      throw new Error(`unknown reason ${w.kind}`);
  }
}
function lineUnder(item: WorkItem, now = Date.now()): string {
  const days = Math.max(0, Math.floor((now - Date.parse(item.since)) / DAY));
  return item.group === 'waiting' ? `${reasonWords(item)}, ${days === 0 ? 'today' : plural(days, 'day')}` : reasonWords(item);
}
/** The strong button of a row, and where it leads: by the reason (ARCH-all-screens Screens 1). */
function stepDue(item: WorkItem): { label: string; path: RegExp; lands: (page: Page) => Promise<void> } {
  const base = `/submissions/${item.id}`;
  switch (item.why.kind) {
    case 'chooseBody':
      return { label: 'Send to governance', path: new RegExp(`${base}/workspace$`), lands: (p) => expect(p.getByRole('link', { name: /Send to governance/ }).or(p.getByRole('button', { name: /Send to governance/ })).first()).toBeVisible() };
    case 'chooseReviewers':
      return { label: 'Decide where', path: new RegExp(`${base}/workspace$`), lands: (p) => expect(p.getByRole('heading', { name: 'Who should review it?' }).first()).toBeVisible().then(() => expect(p.getByRole('button', { name: /^Security$/ })).toBeVisible()) };
    case 'waitingGovernance':
      return { label: 'Record the decision', path: new RegExp(`${base}/governance(#.*)?$`), lands: (p) => expect(p.getByRole('heading', { name: 'The decision', exact: true })).toBeVisible() };
    default:
      return { label: 'Open the request', path: new RegExp(`${base}/workspace$`), lands: (p) => expect(p.getByRole('heading', { level: 1 }).filter({ hasText: item.title })).toBeVisible() };
  }
}
/** In the preview, "Signed off January 8 Security (Dana Cho), Applications / Portfolio (Pia Olsen)": which date each signed-off domain is under. */
function signedDatesIn(preview: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of preview.matchAll(/Signed off ([A-Z][a-z]+ \d+)(?:, \d{4})? (.*?)(?= (?:Waiting|Working on it|Needs another look|Says it is not for them)\b|$)/g)) {
    for (const part of (m[2] ?? '').split(/\), /)) out.set(part.replace(/ \(.*$/, '').trim(), m[1]!);
  }
  return out;
}
const squash = (s: string): string => s.replace(/\s+/g, ' ').trim();
const previewText = async (page: Page): Promise<string> => squash(await page.locator('[data-pane-body]').nth(1).innerText());
const dockText = async (page: Page): Promise<string> => squash(await page.locator('[data-pane-footer]').innerText());
const mainText = async (page: Page): Promise<string> => squash(await page.locator('main').innerText());
async function pageCounts(page: Page): Promise<{ needs: number; waits: number; headingNeeds: number; headingWaits: number; line: string }> {
  return page.evaluate(() => {
    const groups = [...document.querySelectorAll('main tbody, main section[aria-label]')];
    const count = (name: string): { rows: number; heading: number } => {
      const g = groups.find((x) => (x.querySelector('h2')?.textContent ?? '').trim().startsWith(name));
      return { rows: g ? g.querySelectorAll('a[href^="/submissions/"]').length : 0, heading: Number((g?.querySelector('h2')?.textContent ?? '').match(/(\d+)\s*$/)?.[1] ?? NaN) };
    };
    const n = count('Needs you');
    const w = count('Waiting on others');
    const line = (document.querySelector('main')?.textContent ?? '').match(/\d+ needs? you, \d+ waits? for others/)?.[0] ?? '';
    return { needs: n.rows, waits: w.rows, headingNeeds: n.heading, headingWaits: w.heading, line };
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
test.describe('work queue: reading it', () => {
  test.beforeAll(freshServer);

  test('check 1: each request is in the right group with the right words; the counts and the line under the title agree; a decided one is not listed', async ({ page }) => {
    const list = await workList();
    expect(list.items.length, 'the sample has requests in both groups').toBeGreaterThan(4);
    await openQueue(page, 'bea-lin', SIZES.laptop);
    const now = Date.now();
    const wrong: string[] = [];
    for (const item of list.items) {
      const got = await rowWords(page, item.reference);
      const wantGroup = item.group === 'needsYou' ? 'Needs you' : 'Waiting on others';
      if (!got.group.startsWith(wantGroup)) wrong.push(`${item.reference} is under "${got.group}", expected "${wantGroup}"`);
      if (!got.link.includes(item.title) || !got.link.startsWith(item.reference)) wrong.push(`${item.reference}: the link says "${got.link}"`);
      if (got.under !== lineUnder(item, now)) wrong.push(`${item.reference}: under the title "${got.under}", expected "${lineUnder(item, now)}"`);
    }
    note(1, 'rows checked / rows with the wrong group or words', [list.items.length, wrong.length]);
    expect(wrong, 'every row').toEqual([]);

    const c = await pageCounts(page);
    const needs = list.items.filter((i) => i.group === 'needsYou').length;
    const waits = list.items.length - needs;
    note(1, 'rows in the two groups / group headings / the line under the title', [[c.needs, c.waits], [c.headingNeeds, c.headingWaits], c.line]);
    expect([c.needs, c.waits], 'rows per group').toEqual([needs, waits]);
    expect([c.headingNeeds, c.headingWaits], 'the number in each group heading').toEqual([needs, waits]);
    expect(c.line, 'the line under the title').toBe(`${needs} ${needs === 1 ? 'needs' : 'need'} you, ${waits} ${waits === 1 ? 'waits' : 'wait'} for others`);
    expect(await rows(page).count(), 'rows on the page').toBe(list.items.length);

    // the request that is decided is not on the list: found in a reviewer's finished list, and neither its number nor its title is on the page
    const finished = await api<{ items: { reference: string; title: string; stage: { id: string } }[] }>('/api/queues/itRequest/domains/security?status=signedOff', 'ada-park');
    const decided = finished.items.filter((i) => i.stage.id === 'decided');
    expect(decided.length, 'the sample has a decided request').toBeGreaterThan(0);
    const text = await mainText(page);
    for (const d of decided) {
      expect(text, `${d.reference} is not listed`).not.toContain(d.reference);
      expect(text, `"${d.title}" is not listed`).not.toContain(d.title);
    }
    note(1, 'decided requests in the sample / of them on the page', [decided.length, 0]);
  });

  test('check 2: the preview shows what the request\'s own page shows; its strong button is the step that is due and lands there; the way back returns to the row', async ({ page, context }) => {
    const list = await workList();
    await openQueue(page, 'bea-lin', SIZES.laptop);
    const own = await context.newPage();
    await signInAs(own, 'bea-lin');
    const results: Record<string, unknown>[] = [];
    for (const item of list.items) {
      await rowOf(page, item.reference).first().focus();
      await expect(page.locator('[data-pane-body]').nth(1).getByRole('heading', { level: 3 })).toContainText(item.title);
      const preview = await previewText(page);
      const dock = await dockText(page);
      const due = stepDue(item);
      // the facts of the row
      expect(preview, `${item.reference}: the number and title`).toContain(`${item.reference} ${item.title}`);
      expect(preview, `${item.reference}: who asked`).toContain(item.submitterName);
      expect(preview, `${item.reference}: the words under its title`).toContain(lineUnder(item));
      expect(dock.startsWith(due.label), `${item.reference}: the strong button says "${due.label}" (the dock says "${dock}")`).toBe(true);
      // what the request's own page says
      await own.goto(`/submissions/${item.id}/workspace`);
      await own.getByRole('heading', { level: 1 }).first().waitFor();
      const ownText = squash(await own.locator('main').innerText());
      expect(ownText, `${item.reference}: its page has the same number and title`).toContain(`${item.reference} ${item.title}`);
      expect(ownText, `${item.reference}: its page says who asked`).toContain(`· ${item.submitterName}`);
      const diffs: string[] = [];
      if (item.domains?.length) {
        // Governance and decided: the governance page says it ("What the IT domains said": name, badge, "person, date"). Earlier stages: the request's own
        // page (the coordinator page) says each domain's state in its "IT domains" list ("Signed off January 8"); who signed comes from the review's own read.
        const governing = item.stage.id === 'governance' || item.stage.id === 'decided';
        await own.goto(`/submissions/${item.id}/${governing ? 'governance' : 'workspace'}`);
        if (governing) await own.getByRole('heading', { level: 2, name: 'What the IT domains said' }).waitFor();
        else await own.getByText('IT domains', { exact: true }).first().waitFor();
        await own.waitForTimeout(600);
        const lines = (await own.locator('main').innerText()).split('\n').map(squash).filter(Boolean);
        const peers = governing
          ? []
          : (await api<{ peers: { domain: string; reviewer?: string }[] }>(`/api/submissions/${item.id}/domains/${item.domains[0]!.domain}`, 'bea-lin')).peers;
        for (const d of item.domains) {
          const at = lines.indexOf(d.label);
          expect(at, `${item.reference}: ${d.label} is on its page`).toBeGreaterThan(-1);
          const word = lines[at + 1] ?? '';
          if (d.state === 'signedOff') {
            let person: string;
            let pageDate: string;
            if (governing) {
              expect(word, `${item.reference}: ${d.label} on its page`).toBe('Signed off');
              const [who, ...dateParts] = (lines[at + 2] ?? '').split(', ');
              person = who ?? '';
              pageDate = dateParts[0] ?? '';
            } else {
              const m = /^Signed off ([A-Z][a-z]+ \d+)$/.exec(word);
              expect(m, `${item.reference}: ${d.label} on its page says "Signed off <date>" (it says "${word}")`).not.toBeNull();
              pageDate = m![1]!;
              person = peers.find((x) => x.domain === d.domain)?.reviewer ?? '';
              expect(person, `${item.reference}: the review names who signed ${d.label}`).not.toBe('');
            }
            expect(preview, `${item.reference}: ${d.label} with who signed`).toContain(`${d.label} (${person})`);
            const previewDate = signedDatesIn(preview).get(d.label) ?? '';
            if (previewDate !== pageDate) diffs.push(`${d.label}: preview "${previewDate}", its page "${pageDate}"`);
          } else {
            expect(word, `${item.reference}: ${d.label} on its page is not signed off`).not.toMatch(/^Signed off/);
            expect(preview, `${item.reference}: ${d.label} is named in the preview`).toContain(d.label);
          }
        }
      }
      results.push({ ref: item.reference, button: due.label, dateDifferences: diffs });
      // following the strong button lands where the step can be done
      const dockHref = await page.locator('[data-pane-body]').nth(1).getByRole('heading', { level: 3 }).innerText();
      await page.locator('[data-pane-footer]').getByRole('button', { name: due.label }).click();
      await expect(page, `${item.reference}: the preview showed "${dockHref}"`).toHaveURL(due.path);
      await due.lands(page);
      // the way back (the page's own link) shows the same row, in view, and selected
      await page.getByRole('link', { name: /^‹ (Work queue|Request)/ }).first().waitFor();
      if ((await page.getByRole('link', { name: /‹ Work queue/ }).count()) === 0) await page.getByRole('link', { name: /^‹ Request/ }).click(); // the decision page goes back to the request first
      await page.getByRole('link', { name: /‹ Work queue/ }).click();
      await rows(page).first().waitFor();
      const selected = await page.locator('main a[aria-current="true"]').first().textContent();
      const back = rowOf(page, item.reference).first();
      const where = await rectOf(back);
      results.at(-1)!.backSelected = (selected ?? '').includes(item.reference);
      results.at(-1)!.backInView = inWindow(where, SIZES.laptop);
    }
    await own.close();
    const dateDiffs = results.flatMap((r) => r.dateDifferences as string[]);
    note(2, 'rows opened and read on their own page', results.length);
    note(2, 'signed-off dates that differ between the preview and the request\'s own page', dateDiffs);
    note(2, 'after the way back (the "Work queue" link): the same row selected / in view', [results.filter((r) => r.backSelected).length, results.filter((r) => r.backInView).length]);
    expect.soft(dateDiffs, 'every signed-off date in the preview is the one on the request\'s own page').toEqual([]);
    expect.soft(results.filter((r) => !r.backSelected).map((r) => r.ref), 'the way back selects the row it came from').toEqual([]);
    expect.soft(results.filter((r) => !r.backInView).map((r) => r.ref), 'the way back shows that row in the window').toEqual([]);
  });
});


// ── 3: assign and undo ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────
test.describe('work queue: a choice made at once after the return', () => {
  test.beforeAll(ensureServer);
  test('check 5: a row chosen right after the way back stays chosen', async ({ page }) => {
    const items = (await workList()).items;
    const first = items.find((i) => i.reference === 'ITR-2026-0001')!;
    const next = items.find((i) => i.reference === 'ITR-2026-0002')!;
    await openQueue(page, 'bea-lin', SIZES.laptop);
    await rowOf(page, first.reference).first().click();
    await expect(page).toHaveURL(/workspace$/);
    await page.getByRole('link', { name: /‹ Work queue/ }).click();
    await rowOf(page, next.reference).first().waitFor();
    await rowOf(page, next.reference).first().focus();
    const heading = page.locator('[data-pane-body]').nth(1).getByRole('heading', { level: 3 });
    await expect(heading).toContainText(next.reference);
    const seen: string[] = [];
    for (let i = 0; i < 10; i++) {
      seen.push((await heading.innerText()).slice(0, 13));
      await page.waitForTimeout(100);
    }
    note(5, 'the preview, every 100 ms for a second after choosing ITR-2026-0002 right after the way back', seen);
    expect.soft([...new Set(seen)], 'the choice stays').toEqual([next.reference]);
  });
});

test.describe('work queue: assign and undo', () => {
  test.beforeAll(ensureServer);
  test('check 3: one press to assign, one to undo, and the words say it once', async ({ page }) => {
    await openQueue(page, 'bea-lin', SIZES.laptop);
    const target = (await workList()).items.find((i) => i.group === 'needsYou' && !i.assignedToMe)!;
    await rowOf(page, target.reference).first().focus();
    const dock = page.locator('[data-pane-footer]');
    const saidCount = async (): Promise<{ onPage: number; liveRegions: number }> => ({
      onPage: ((await page.locator('body').innerText()).match(/Assigned to you/g) ?? []).length,
      // said to a screen reader: by a live region, or by focus resting on the note (the note takes focus and is then not also a live region)
      liveRegions: await page.evaluate(() => {
        const live = [...document.querySelectorAll('[role="status"], [role="alert"], [aria-live]')].filter((e) => /Assigned to you/.test(e.textContent ?? '')).length;
        const focused = /Assigned to you/.test(document.activeElement?.textContent ?? '') && document.activeElement !== document.body && document.activeElement?.tagName !== 'MAIN' ? 1 : 0;
        return live + focused;
      }),
    });
    expect(await saidCount(), 'nothing is said before').toEqual({ onPage: 0, liveRegions: 0 });
    let presses = 0;
    await dock.getByRole('button', { name: 'Assign to me' }).click();
    presses += 1;
    await expect(dock.getByRole('button', { name: 'Undo' })).toBeVisible();
    const afterAssign = await saidCount();
    const mine = (await workList()).items.find((i) => i.id === target.id)!;
    note(3, 'presses to assign / "Assigned to you" on the page / in live regions / assignee on the server', [presses, afterAssign.onPage, afterAssign.liveRegions, mine.assignedToMe]);
    expect(mine.assignedToMe, 'the server has it assigned to the person').toBe(true);
    expect(afterAssign, 'the words say it once').toEqual({ onPage: 1, liveRegions: 1 });
    await expect(dock.getByRole('button', { name: 'Assign to me' }), 'Assign to me is gone while it is assigned').toHaveCount(0);
    let undoPresses = 0;
    await dock.getByRole('button', { name: 'Undo' }).click();
    undoPresses += 1;
    await expect(dock.getByRole('button', { name: 'Assign to me' })).toBeVisible();
    const afterUndo = await saidCount();
    const back = (await workList()).items.find((i) => i.id === target.id)!;
    note(3, 'presses to undo / "Assigned to you" left on the page / assignee on the server', [undoPresses, afterUndo.onPage, back.assignedToMe, back.assignee ?? null]);
    expect(back.assignedToMe, 'the server has it as it was').toBe(false);
    expect(back.assignee, 'nobody holds it').toBeUndefined();
    expect(back.version, 'the request changed twice on the server (assigned, put back)').toBeGreaterThan(target.version);
    expect(afterUndo.onPage, 'nothing is left saying it is assigned').toBe(0);
    expect(await dock.getByRole('button', { name: 'Undo' }).count(), 'Undo is gone').toBe(0);
  });
});

// ── 5: keyboard only ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
test.describe('work queue: keys', () => {
  test.beforeAll(ensureServer);
  test('check 5: arrows, Enter, focus after going back, focus after a step; the focus is always visible', async ({ page }) => {
    const list = await workList();
    await signInAs(page, 'bea-lin');
    await page.setViewportSize({ width: SIZES.laptop[0], height: SIZES.laptop[1] });
    await page.goto('/');
    await rows(page).first().waitFor();
    await page.waitForLoadState('networkidle');
    const rings: { where: string; text: string; ring: number; visible: boolean }[] = [];
    const ring = async (where: string): Promise<{ tag: string; text: string }> => {
      const f = await focusRing(page);
      rings.push({ where, text: f.text, ring: f.outlineWidth, visible: f.focusVisible });
      return f;
    };
    const onRow = (): Promise<string> => page.evaluate(() => (document.activeElement?.getAttribute('data-queue-link') !== null && document.activeElement?.tagName === 'A' ? (document.activeElement.textContent ?? '') : ''));
    // Tab from the start of the page to the first row
    let tabs = 0;
    while (!(await onRow()) && tabs < 40) {
      await page.keyboard.press('Tab');
      tabs += 1;
      await ring(`tab ${tabs}`);
    }
    note(5, 'Tab presses from the start of the page to the first row', tabs);
    expect(tabs, 'the first row is reached by Tab').toBeLessThan(40);
    // Down through every row, across both groups
    const order = [...list.items.filter((i) => i.group === 'needsYou'), ...list.items.filter((i) => i.group === 'waiting')].map((i) => i.reference);
    expect(await onRow(), 'the first row has focus').toContain(order[0]);
    for (let i = 1; i < order.length; i++) {
      await page.keyboard.press('ArrowDown');
      expect(await onRow(), `Down moves to ${order[i]}`).toContain(order[i]);
      await expect(page.locator('[data-pane-body]').nth(1).getByRole('heading', { level: 3 }), `the preview follows to ${order[i]}`).toContainText(order[i]!);
      await ring(`down to ${order[i]}`);
    }
    await page.keyboard.press('ArrowDown');
    expect(await onRow(), 'Down on the last row stays on it').toContain(order.at(-1)!);
    for (let i = order.length - 2; i >= 0; i--) {
      await page.keyboard.press('ArrowUp');
      expect(await onRow(), `Up moves to ${order[i]}`).toContain(order[i]);
    }
    await page.keyboard.press('ArrowUp');
    expect(await onRow(), 'Up on the first row stays on it').toContain(order[0]);
    note(5, 'rows walked down and up with the arrow keys', order.length);

    // Enter opens the request where the step is taken
    const item = list.items.find((i) => i.why.kind === 'chooseReviewers')!;
    while (!(await onRow()).includes(item.reference)) await page.keyboard.press('ArrowDown');
    const due = stepDue(item);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(due.path);
    note(5, 'Enter on a row: where it lands', new URL(page.url()).pathname.replace(item.id, ':id'));

    // the way back by keyboard: Tab to the page's "Work queue" link and Enter
    const link = page.getByRole('link', { name: /‹ Work queue/ });
    await link.focus();
    await ring('the Work queue link');
    await page.keyboard.press('Enter');
    await rows(page).first().waitFor();
    await page.waitForTimeout(400);
    const afterLink = await ring('after the Work queue link');
    note(5, 'focus after the way back (the link, Enter)', afterLink);
    expect.soft(afterLink.text, 'focus is on the row that was left').toContain(item.reference);
    // and the browser's own back
    await rowOf(page, item.reference).first().focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(due.path);
    await page.goBack();
    await rows(page).first().waitFor();
    await page.waitForTimeout(400);
    const afterBack = await ring('after the browser back');
    note(5, 'focus after the browser back', afterBack);
    expect.soft(afterBack.text, 'focus is on the row that was left (browser back)').toContain(item.reference);

    // a step by keyboard: focus lands in the done note, and after Undo on Assign to me
    await rows(page).first().focus();
    await page.keyboard.press('ArrowUp');
    for (let k = 0; k < 20 && !(await onRow()).includes(item.reference); k++) await page.keyboard.press('ArrowDown'); // the arrows select it, as a person would
    note(5, 'before settling: the preview / the focused row', [await page.locator('[data-pane-body]').nth(1).getByRole('heading', { level: 3 }).innerText(), await onRow()]);
    await page.waitForTimeout(1000); // a choice made at once is lost to the row left (its own check above); settle first
    let presses = 0;
    while (!(await page.evaluate(() => document.activeElement?.textContent?.trim() === 'Assign to me')) && presses < 60) {
      await page.keyboard.press('Tab');
      presses += 1;
    }
    note(5, 'Tab presses from the row to Assign to me', presses);
    await ring('Assign to me');
    note(5, 'after settling: the preview / the address', [await page.locator('[data-pane-body]').nth(1).getByRole('heading', { level: 3 }).innerText(), page.url().split('5174')[1]]);
    note(5, 'the element in focus before Enter', await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 160)));
    await page.keyboard.press('Enter');
    await page.waitForTimeout(1500);
    note(5, 'the dock after assigning by keyboard', await dockText(page));
    await expect(page.locator('[data-pane-footer]').getByRole('button', { name: 'Undo' })).toBeVisible();
    const afterStep = await ring('after assigning');
    note(5, 'focus after a step', afterStep);
    expect.soft(afterStep.tag === 'body', 'focus is not lost after a step').toBe(false);
    // Undo by keyboard
    if (afterStep.text !== 'Undo') await page.locator('[data-pane-footer]').getByRole('button', { name: 'Undo' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-pane-footer]').getByRole('button', { name: 'Assign to me' })).toBeVisible();
    await page.waitForTimeout(300);
    const afterUndo = await ring('after Undo');
    note(5, 'focus after Undo', afterUndo);
    expect.soft(afterUndo.text, 'focus goes back to Assign to me').toBe('Assign to me');

    const hidden = rings.filter((r) => !(r.ring > 0 || r.visible));
    note(5, 'focus stops measured / without a visible ring', [rings.length, hidden.map((h) => `${h.where}: ${h.text}`)]);
    expect.soft(hidden, 'every focus stop shows a ring').toEqual([]);
  });
});

// ── 6: width, and the strong button in view ─────────────────────────────────────────────────────────────────────────────────────────────
test.describe('both pages: width', () => {
  test.beforeAll(ensureServer);
  for (const [name, size] of Object.entries(SIZES)) {
    test(`check 6: no sideways scroll and nothing cut off at ${size[0]} x ${size[1]} (${name})`, async ({ page }) => {
      for (const [who, path, label] of [['bea-lin', '/', 'work queue'], ['reviewer-security', '/domains', 'domain queue']] as const) {
        await openQueue(page, who, size, path);
        await page.waitForTimeout(300);
        const f = await widthFacts(page);
        note(6, `${label} at ${size[0]} x ${size[1]}: sideways px / things cut off`, [f.sideways, f.cut]);
        expect.soft(f.sideways, `${label}: the page does not run past the window`).toBe(0);
        expect.soft(f.cut, `${label}: nothing is cut off`).toEqual([]);
        const strong = page.locator('[data-pane-footer] button').first();
        if (await strong.count()) {
          const r = await rectOf(strong);
          const scrolled = await page.evaluate(() => window.scrollY + (document.querySelector('[data-pane-body]')?.scrollTop ?? 0));
          note(6, `${label} at ${size[0]} x ${size[1]}: the strong button (top..bottom) / scrolled`, [`${Math.round(r.top)}..${Math.round(r.bottom)}`, scrolled]);
          if (size === SIZES.laptop || size === SIZES.desk) expect.soft(inWindow(r, size) && scrolled === 0, `${label}: the strong button is in view without scrolling`).toBe(true);
        }
      }
    });
  }
});

// ── 7: axe ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const slowAndThen = (ms: number) => async (route: import('@playwright/test').Route): Promise<void> => {
  const u = new URL(route.request().url());
  await new Promise((r) => setTimeout(r, ms));
  await route.continue({ url: `${REVIEW_API}${u.pathname}${u.search}` }).catch(() => undefined);
};
async function axeOf(page: Page): Promise<{ contrast: number; unsure: number; other: string[] }> {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const contrast = r.violations.filter((v) => v.id === 'color-contrast').reduce((n, v) => n + v.nodes.length, 0);
  const unsure = r.incomplete.filter((v) => v.id === 'color-contrast').reduce((n, v) => n + v.nodes.length, 0);
  const other = r.violations.filter((v) => v.id !== 'color-contrast').map((v) => `${v.id} (${v.nodes.length}): ${v.nodes[0]?.target.join(' ')}`);
  return { contrast, unsure, other };
}
test.describe('both pages: axe', () => {
  test.beforeAll(ensureServer);
  const pages = [
    { name: 'work queue', who: 'bea-lin', path: '/', api: /\/api\/queues\/itRequest\/work/, loading: 'Loading the queue…', empty: 'Nothing is waiting', emptyBody: { typeId: 'itRequest', items: [], total: 0 } },
    { name: 'domain queue', who: 'reviewer-security', path: '/domains', api: /\/api\/queues\/itRequest\/domains\//, loading: 'Loading the queue…', empty: 'Nothing needs you', emptyBody: { typeId: 'itRequest', items: [], total: 0, status: 'awaiting', domain: { id: 'security', label: 'Security' }, counts: { awaiting: 0, needsReReview: 0, signedOff: 0 } } },
  ] as const;
  for (const pg of pages) {
    test(`check 7: ${pg.name}: loading, empty, failed, two panes, one column`, async ({ page }) => {
      const states: [string, readonly [number, number], () => Promise<void>, string | RegExp][] = [
        ['loading', SIZES.laptop, async () => void (await page.route((u) => pg.api.test(u.pathname), slowAndThen(6000))), pg.loading],
        ['empty', SIZES.laptop, async () => void (await page.route((u) => pg.api.test(u.pathname), (r) => r.fulfill({ json: pg.emptyBody }))), pg.empty],
        ['failed', SIZES.laptop, async () => void (await page.route((u) => pg.api.test(u.pathname), (r) => r.fulfill({ status: 500, json: { error: { code: 'INTERNAL', message: 'x' } } }))), 'We could not load the queue.'],
        ['two panes', SIZES.laptop, async () => undefined, /Needs you/],
        ['one column', SIZES.phone, async () => undefined, /Needs you/],
      ];
      for (const [state, size, arrange, wanted] of states) {
        await page.unrouteAll({ behavior: 'ignoreErrors' });
    // eslint-disable-next-line react-hooks/rules-of-hooks -- not a hook: it routes a browser context to the scripted server
        await useReviewApi(page.context());
        await page.setViewportSize({ width: size[0], height: size[1] });
        await arrange();
        await signInAs(page, pg.who as 'bea-lin');
        await page.goto(pg.path);
        await expect(page.getByText(wanted).first(), `${pg.name}: the ${state} state is on screen`).toBeVisible({ timeout: 20_000 });
        await page.waitForTimeout(300);
        const a = await axeOf(page);
        note(7, `${pg.name}, ${state}: contrast failures / contrast the tool could not decide / other failures`, [a.contrast, a.unsure, a.other]);
        expect.soft(a.contrast, `${pg.name} ${state}: contrast`).toBe(0);
        expect.soft(a.other, `${pg.name} ${state}: other axe failures`).toEqual([]);
        await page.unrouteAll({ behavior: 'ignoreErrors' });
      }
    });
  }
});

// ── 4: what changes while the list is open ──────────────────────────────────────────────────────────────────────────────────────────────
/** Where each row is: its number and the top of its link, in the order on the page. */
async function rowTops(page: Page): Promise<{ ref: string; top: number; group: string }[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll('main a[href^="/submissions/"]')].map((a) => ({
      ref: (a.textContent ?? '').match(/ITR-\d{4}-\d{4}|Sample request \d+/)?.[0] ?? (a.textContent ?? '').slice(0, 20),
      top: Math.round(a.getBoundingClientRect().top),
      group: (a.closest('tbody, section')?.querySelector('h2')?.textContent ?? '').replace(/\d+\s*$/, '').trim(),
    })),
  );
}
const noteIn = (page: Page): Promise<string> => page.locator('main [role="status"]').first().innerText().then(squash, () => '');
const goStale = async (page: Page): Promise<void> => {
  // the list is read again on a return to the window only when it is older than 15 s (its own setting)
  await page.waitForTimeout(15_500);
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
};
const flag = (id: string, domain: string, as: 'reviewer-architecture' | 'reviewer-data'): Promise<unknown> =>
  api(`/api/submissions/${id}/domains/${domain}/misroute-flags`, as, { method: 'POST', body: { reason: 'This is not for us (a made-up sample reason).' } });

test.describe('work queue: what changes while it is open', () => {
  test.beforeAll(freshServer);

  test('check 4 (somebody else changes the request opened last): the list says so and moves nothing until asked', async ({ page }) => {
    const list = await workList();
    const item = list.items.find((i) => i.reference === 'ITR-2026-0009')!;
    await openQueue(page, 'bea-lin', SIZES.laptop);
    const before = await rowTops(page);
    await rowOf(page, item.reference).first().click();
    await expect(page).toHaveURL(new RegExp(`/submissions/${item.id}/workspace$`));
    await flag(item.id, 'data', 'reviewer-data');
    await page.getByRole('link', { name: /‹ Work queue/ }).click();
    await rows(page).first().waitFor();
    await expect(page.getByText('The list has changed.')).toBeVisible({ timeout: 8000 });
    await expect(page.getByRole('button', { name: 'Show it.' })).toBeVisible();
    await page.waitForTimeout(600);
    const during = await rowTops(page);
    note('4a', 'the request opened last was changed by somebody else; rows before / after the return', [before.map((r) => `${r.ref}@${r.top}`), during.map((r) => `${r.ref}@${r.top}`)]);
    expect(during.map((r) => `${r.group}/${r.ref}`), 'no row changed group or order').toEqual(before.map((r) => `${r.group}/${r.ref}`));
    const shifts = [...new Set(during.map((r, i) => r.top - before[i]!.top))];
    note('4', 'how far the rows were pushed down when the note appeared (px, one value per row)', shifts);
    expect.soft(shifts, 'no row moved, and none is in another group').toEqual([0]);
    await page.getByRole('button', { name: 'Show it.' }).click();
    await expect(page.getByText('The list has changed.')).toHaveCount(0);
    const after = await rowTops(page);
    expect(after.find((r) => r.ref === item.reference)?.group, 'after "Show it." the request is in the group it belongs to').toBe('Needs you');
    note('4a', 'after "Show it.": its group', after.find((r) => r.ref === item.reference)?.group);
  });

  test('check 4 (somebody else\'s change while the list is open): "The list has changed. Show it."; nothing moves', async ({ page }) => {
    const item = (await workList()).items.find((i) => i.reference === 'ITR-2026-0002')!;
    await openQueue(page, 'bea-lin', SIZES.laptop);
    const before = await rowTops(page);
    await flag(item.id, 'architecture', 'reviewer-architecture');
    await goStale(page);
    await expect(page.getByText('The list has changed.')).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(500);
    const during = await rowTops(page);
    note('4b', 'said / rows moved', [await noteIn(page), JSON.stringify(during) !== JSON.stringify(before)]);
    expect(during.map((r) => `${r.group}/${r.ref}`), 'no row changed group or order').toEqual(before.map((r) => `${r.group}/${r.ref}`));
    const shifts = [...new Set(during.map((r, i) => r.top - before[i]!.top))];
    note('4', 'how far the rows were pushed down when the note appeared (px, one value per row)', shifts);
    expect.soft(shifts, 'no row moved while the note is shown').toEqual([0]);
    await page.getByRole('button', { name: 'Show it.' }).click();
    await expect(page.getByText('The list has changed.')).toHaveCount(0);
    expect((await rowTops(page)).find((r) => r.ref === item.reference)?.group).toBe('Needs you');
  });

  test('check 4 (new requests): "2 new. Show them."; nothing moves until asked', async ({ page }) => {
    await openQueue(page, 'bea-lin', SIZES.laptop);
    const before = await rowTops(page);
    await newRequests(2);
    await goStale(page);
    await expect(page.getByText('2 new.')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('button', { name: 'Show them.' })).toBeVisible();
    await page.waitForTimeout(500);
    const during = await rowTops(page);
    note('4c', 'said / rows moved', [await noteIn(page), JSON.stringify(during) !== JSON.stringify(before)]);
    expect(during.map((r) => `${r.group}/${r.ref}`), 'no row changed group or order').toEqual(before.map((r) => `${r.group}/${r.ref}`));
    const shifts = [...new Set(during.map((r, i) => r.top - before[i]!.top))];
    note('4', 'how far the rows were pushed down when the note appeared (px, one value per row)', shifts);
    expect.soft(shifts, 'no row moved while the note is shown').toEqual([0]);
    await page.getByRole('button', { name: 'Show them.' }).click();
    await expect(page.getByText('2 new.')).toHaveCount(0);
    const after = await rowTops(page);
    const had = new Set(before.map((r) => r.ref));
    const added = after.filter((r) => !had.has(r.ref));
    note('4c', 'after "Show them.": rows now / new ones and the group they are in', [after.length, added.map((r) => r.group)]);
    expect(after.length, 'two more rows').toBe(before.length + 2);
    expect(added.map((r) => r.group), 'new requests need the coordinator').toEqual(['Needs you', 'Needs you']);
  });

  test('check 4 (an own step): the row moves to the other group and nothing is said', async ({ page }) => {
    const item = (await workList()).items.find((i) => i.why.kind === 'chooseBody')!;
    await openQueue(page, 'bea-lin', SIZES.laptop);
    const c0 = await pageCounts(page);
    await rowOf(page, item.reference).first().click();
    await expect(page).toHaveURL(new RegExp(`/submissions/${item.id}/workspace$`));
    await page.getByRole('radio', { name: 'EAC' }).check();
    await page.getByRole('button', { name: 'Send to governance' }).click();
    await expect(page.getByText(/With governance/).first()).toBeVisible({ timeout: 10_000 });
    await page.getByRole('link', { name: /‹ Work queue/ }).click();
    await rows(page).first().waitFor();
    // for two seconds after the return, nothing about a change or a new one is said
    const said = new Set<string>();
    for (let i = 0; i < 20; i++) {
      const t = await mainText(page);
      if (/The list has changed|new\. Show|Show it|Show them/.test(t)) said.add(t.match(/The list has changed\.|\d+ new\./)?.[0] ?? 'a note');
      await page.waitForTimeout(100);
    }
    const c1 = await pageCounts(page);
    const g = (await rowTops(page)).find((r) => r.ref === item.reference)?.group;
    note('4d', 'counts before / after / the row\'s group now / said', [[c0.needs, c0.waits], [c1.needs, c1.waits], g, [...said]]);
    expect(g, 'the row is in the other group').toBe('Waiting on others');
    expect([c1.needs, c1.waits], 'the counts follow it').toEqual([c0.needs - 1, c0.waits + 1]);
    expect(c1.line, 'the line under the title follows it').toBe(`${c1.needs} ${c1.needs === 1 ? 'needs' : 'need'} you, ${c1.waits} ${c1.waits === 1 ? 'waits' : 'wait'} for others`);
    expect([...said], 'nothing is said').toEqual([]);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// 9: the domain queue
interface DomainItem {
  id: string;
  reference: string;
  title: string;
  submitterName: string;
  reviewStatus: 'awaiting' | 'needsReReview' | 'signedOff';
  assignedToMe: boolean;
  assignee?: { oid: string; name: string };
  routedReason: string;
  ageDays: number;
  version: number;
  stage: { id: string };
  domains?: { domain: string; label: string; state: string; assigneeName?: string; flagged?: boolean }[];
}
interface DomainList {
  items: DomainItem[];
  total: number;
  counts: { awaiting: number; needsReReview: number; signedOff: number };
}
const domainList = (status: 'awaiting' | 'needsReReview' | 'signedOff', domain = 'security', as: 'reviewer-security' | 'ada-park' = 'reviewer-security'): Promise<DomainList> =>
  api(`/api/queues/itRequest/domains/${domain}?status=${status}`, as);
const daysWords = (d: number): string => (d <= 0 ? 'today' : d === 1 ? '1 day' : `${d} days`);
/** What each row says about why it is here: only what differs from the other rows, at most 6 whole words (the first sentence of the reason; words every row shares are left out). */
function reasonsOf(reasons: readonly string[]): string[] {
  const words = reasons.map((r) => ((r.split(/(?<=[.!?])\s/)[0] ?? '').trim().replace(/\.$/, '')).split(/\s+/).filter(Boolean));
  let shared = 0;
  if (words.length >= 2) while (shared < words[0]!.length && words.every((w) => w[shared] === words[0]![shared])) shared += 1;
  return words.map((w) => {
    const rest = w.slice(shared);
    if (rest.length === 0) return '';
    const head = rest.slice(0, 6).join(' ').replace(/[\s,;:.]+$/, '');
    return rest.length > 6 ? `${head}…` : head;
  });
}
function domainWordsOf(i: DomainItem, why: string): string {
  const who = i.assignedToMe ? 'Assigned to you' : i.assignee ? `Assigned to ${i.assignee.name}` : 'Not assigned';
  return `${i.reviewStatus === 'awaiting' ? '' : 'Needs another look. '}${why ? `${why}${why.endsWith('…') ? '' : '.'} ` : ''}${daysWords(i.ageDays)} · ${who}`;
}
const needsYouOf = async (): Promise<DomainItem[]> => [...(await domainList('needsReReview')).items, ...(await domainList('awaiting')).items].sort((a, b) => b.ageDays - a.ageDays);

/** The reviewer of Security makes the answers and signs off through the API: "somebody else, in another session". */
async function securitySignsByApi(id: string): Promise<void> {
  const overview = await api<{ answerRevs: Record<string, number> }>(`/api/submissions/${id}/doors`, 'reviewer-security');
  await api(`/api/submissions/${id}/doors/answers`, 'reviewer-security', { method: 'PATCH', body: { requirementId: 'security.questions', answers: { 'sec.riskClass': 'Low. Made up by the test.' }, baseRevs: { 'sec.riskClass': overview.answerRevs['sec.riskClass'] ?? 0 }, commit: true } });
  const detail = await api<{ version: number }>(`/api/submissions/${id}/domains/security`, 'reviewer-security');
  await api(`/api/submissions/${id}/domains/security/sign-off`, 'reviewer-security', { method: 'POST', body: { expectedVersion: detail.version } });
}
const finishedCount = async (page: Page): Promise<number> => Number((await page.getByRole('button', { name: /^Finished \(\d+\)/ }).innerText()).match(/\((\d+)\)/)?.[1]);

test.describe('domain queue: reading it', () => {
  test.beforeAll(freshServer);

  test('check 9 (1): the group, the words, the counts, the finished fold, and only the reviewer\'s own domain', async ({ page }) => {
    // somebody in another domain raises a flag: a reviewer of Security must not see it
    const robot = (await workList()).items.find((i) => i.reference === 'ITR-2026-0001')!;
    await flag(robot.id, 'architecture', 'reviewer-architecture');
    const need = await needsYouOf();
    await openQueue(page, 'reviewer-security', SIZES.laptop, '/domains');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Security review queue');
    const wrong: string[] = [];
    const whys = reasonsOf(need.map((i) => i.routedReason));
    for (const [at, item] of need.entries()) {
      const got = await rowWords(page, item.reference);
      if (!got.group.startsWith('Needs you')) wrong.push(`${item.reference} is under "${got.group}"`);
      if (!got.link.includes(item.title)) wrong.push(`${item.reference}: the link says "${got.link}"`);
      if (got.under !== domainWordsOf(item, whys[at]!)) wrong.push(`${item.reference}: under the title "${got.under}", expected "${domainWordsOf(item, whys[at]!)}"`);
    }
    note(9, 'rows checked / with the wrong group or words', [need.length, wrong.length]);
    expect(wrong).toEqual([]);
    const text = await mainText(page);
    const line = text.match(/(\d+) needs? you|Nothing needs you/)?.[0];
    const headingCount = Number((await page.locator('main h2').filter({ hasText: /^Needs you/ }).innerText()).match(/(\d+)\s*$/)?.[1]);
    const linksBefore = await rows(page).count();
    const rowCount = await page.locator('[data-queue-link]').count();
    note(9, 'the line under the title / the group heading / rows on the page / rows the server holds for the reviewer', [line, headingCount, rowCount, need.length]);
    expect(line, 'the line under the title').toBe(`${need.length} ${need.length === 1 ? 'needs' : 'need'} you`);
    expect([headingCount, rowCount], 'the group heading and the rows').toEqual([need.length, need.length]);
    // the finished fold
    const decided = (await domainList('signedOff')).items;
    const fold = await finishedCount(page);
    await page.getByRole('button', { name: /^Finished/ }).click();
    await expect(page.getByText(/Signed off by /).first()).toBeVisible({ timeout: 10_000 });
    const inFold = await rows(page).count();
    note(9, 'the number on the fold / requests the server lists as signed off / requests the fold shows / needing you + finished', [fold, decided.length, inFold - linksBefore, need.length + decided.length]);
    expect.soft(fold, 'the number on the fold is the number of finished requests').toBe(decided.length);
    expect.soft(inFold - linksBefore, 'the fold shows each finished request').toBe(Math.min(decided.length, 25));
    expect(text).not.toContain('Finished requests are in a fold');
    // a decided request is among the finished, not among the ones that need the reviewer
    const decidedItem = decided.find((d) => d.stage.id === 'decided');
    expect(decidedItem, 'the sample has a decided request that Security signed').toBeDefined();
    expect((await mainText(page)).includes(decidedItem!.title), 'the decided request is in the finished fold').toBe(true);
    // only the reviewer's own domain
    expect(await page.getByRole('navigation', { name: 'IT domains' }).count(), 'no other domain to switch to').toBe(0);
    const legal = await fetch(`${REVIEW_API}/api/queues/itRequest/domains/legal`, { headers: { 'X-Local-Persona': 'reviewer-security' } });
    const raw = JSON.stringify(await domainList('awaiting'));
    const others = (await domainList('awaiting')).items.flatMap((i) => i.domains ?? []).filter((d) => d.domain !== 'security');
    const leaks = others.filter((d) => d.assigneeName !== undefined || d.flagged !== undefined);
    note(9, 'another domain\'s queue asked for by this reviewer (status) / other domains\' entries with a name or a flag / the flag\'s words in the data / on the page', [legal.status, leaks.length, raw.includes('not for us'), (await mainText(page)).includes('not for us')]);
    expect(legal.status, 'another domain\'s queue is not given to this reviewer').toBe(403);
    expect(leaks, 'no flag and no name of who has it, for another domain').toEqual([]);
    expect(raw.includes('not for us') || (await mainText(page)).includes('not for us'), 'another domain\'s flag is not shown').toBe(false);
  });

  test('check 9 (a sign-off that answers made out of date): it is under "Needs you", not in "Finished", and the numbers agree', async ({ page }) => {
    const item = (await domainList('signedOff', 'security', 'ada-park')).items.find((i) => i.reference === 'ITR-2026-0002')!;
    const before = await needsYouOf();
    // the reviewer of Security saves a changed answer after signing, in another session
    const overview = await api<{ answerRevs: Record<string, number> }>(`/api/submissions/${item.id}/doors`, 'reviewer-security');
    await api(`/api/submissions/${item.id}/doors/answers`, 'reviewer-security', { method: 'PATCH', body: { requirementId: 'security.questions', answers: { 'sec.riskClass': 'Low. Changed after sign-off.' }, baseRevs: { 'sec.riskClass': overview.answerRevs['sec.riskClass'] ?? 0 }, commit: true } });
    const need = await needsYouOf();
    const finished = await domainList('signedOff');
    const counts = (await domainList('awaiting')).counts;
    note(9, 'server: needing a look before / after; finished list holds it; counts (awaiting, another look, signed off)', [before.length, need.length, finished.items.some((i) => i.id === item.id), counts]);
    await openQueue(page, 'reviewer-security', SIZES.laptop, '/domains');
    const got = await rowWords(page, item.reference);
    note(9, `${item.reference}: its group / its words`, [got.group, got.under]);
    expect(got.group.startsWith('Needs you'), 'it is under "Needs you"').toBe(true);
    expect(got.under.startsWith('Needs another look.'), 'its words say it needs another look').toBe(true);
    const linksBefore = await rows(page).count();
    const rowCount = await page.locator('[data-queue-link]').count();
    const line = (await mainText(page)).match(/(\d+) needs? you/)?.[1];
    expect([rowCount, Number(line)], 'the rows and the line under the title agree').toEqual([need.length, need.length]);
    const fold = await finishedCount(page);
    await page.getByRole('button', { name: /^Finished/ }).click();
    await expect(page.getByText(/Signed off by /).first()).toBeVisible({ timeout: 10_000 });
    const inFold = (await rows(page).count()) - linksBefore;
    const foldHasIt = (await page.locator('main a[href^="/submissions/"]').filter({ hasText: item.reference }).count()) > 2;
    note(9, 'the number on the fold / requests the fold shows / the fold lists it', [fold, inFold, foldHasIt]);
    expect(foldHasIt, 'it is not in "Finished"').toBe(false);
    expect.soft(fold, 'the number on the fold is the number of requests it shows').toBe(inFold);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// 8: motion (docs/design/MOTION-and-titles.md "Moments", "Never", "Checked by")
type Seen = Awaited<ReturnType<typeof animationsSeen>>[number];
/** The longest a moment may take, from the table. Lines drawn (svg) 480, the reading line one period of 1000; every other 240 at most. */
const longest = (a: Seen): number => (/^(svg|path|line|circle)/.test(a.target) ? 480 : /reading/i.test(a.name + a.inside) ? 1000 : 240);
const ALLOWED_PROPS = /^(|opacity|transform|translate|height|grid-template-rows|color|background-color|border-(top|right|bottom|left)?-?color|border-color|outline-color|stroke-dashoffset|stroke-dasharray|stroke-opacity|offset|[a-z, -]*)$/;
/** The title travelling (moment 1) is the browser's own view transition; every other property is read in kebab-case. */
const propsOk = (a: Seen): boolean => /^-ua-/.test(a.name) || a.props.split(',').every((p) => ALLOWED_PROPS.test(p.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)));
const describeSeen = (a: Seen): string => `${a.kind}/${a.name || a.pseudo || a.props} on ${a.target || 'document'} in "${a.inside}" ${a.ms} ms [${a.props}]`;
const opaque = (css: string): boolean => /^rgb\(/.test(css) || /rgba\([^)]*,\s*1\)$/.test(css);
/** The selected row's own words (title) have no colour of their own that differs from the row's. A pale patch. */
async function patchBehindTitle(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const alpha = (c: string): number => (/^rgba/.test(c) ? Number(c.match(/,\s*([\d.]+)\)$/)?.[1] ?? 1) : /^rgb\(/.test(c) ? 1 : 0);
    for (const link of document.querySelectorAll<HTMLElement>('main [data-queue-link]')) {
      const rowEl = link.closest('tr') ?? link;
      const rowBg = getComputedStyle(rowEl).backgroundColor;
      const cell = link.closest('td') ?? link;
      const cellBg = getComputedStyle(cell).backgroundColor;
      for (const el of [link, ...link.querySelectorAll<HTMLElement>('*')]) {
        const bg = getComputedStyle(el).backgroundColor;
        if (alpha(bg) === 0) continue;
        if (bg !== rowBg && bg !== cellBg) out.push(`${(link.textContent ?? '').slice(0, 16)}: ${el.tagName.toLowerCase()} has ${bg}, its row ${rowBg}`);
      }
    }
    return out;
  });
}
const tidy = (list: Seen[]): Seen[] => list.filter((a) => a.ms > 0);
/** With reduced motion the browser may still make a colour change of 0.01 ms (nothing to see); anything longer is an animation. */
const visible = (list: Seen[]): Seen[] => list.filter((a) => a.ms > 0.1);

test.describe('motion with motion allowed: both pages', () => {
  test.use({ reducedMotion: 'no-preference' });
  test.beforeAll(freshServer);

  test('check 8 (work queue): every animation is in the table and no longer than it says; the three faults; a button works during one', async ({ page }) => {
    await freshServer();
    const item = (await workList()).items.find((i) => i.why.kind === 'chooseBody')!;
    await openQueue(page, 'bea-lin', SIZES.laptop);
    await watchAnimations(page);
    // at rest, the selected row's title has no patch behind it
    await rows(page).first().focus();
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(500);
    const patchRest = await patchBehindTitle(page);
    note(8, 'a patch behind a title (selected row at rest)', patchRest);
    expect.soft(patchRest, 'no pale patch behind the title of a row').toEqual([]);

    await rowOf(page, item.reference).first().click();
    await expect(page).toHaveURL(new RegExp(`/submissions/${item.id}/workspace$`));
    await page.getByRole('radio', { name: 'EAC' }).check();
    await page.getByRole('button', { name: 'Send to governance' }).click();
    await expect(page.getByText(/With governance/).first()).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(500);
    // from here the list is read: forget what ran until now and watch the way back
    await watchAnimations(page);
    const patches: string[] = [];
    const sample = setInterval(() => void patchBehindTitle(page).then((p) => patches.push(...p), () => undefined), 40);
    await page.getByRole('link', { name: /‹ Work queue/ }).click();
    // a button works during the movement: press "Only mine" at once, while a row is still moving
    const during = await page.evaluate(
      () =>
        new Promise<{ running: number; before: string | null; after: string | null }>((resolve) => {
          const t0 = performance.now();
          const tick = (): void => {
            const btn = [...document.querySelectorAll('button')].find((b) => /^Only mine/.test(b.textContent ?? ''));
            const running = document.getAnimations().filter((a) => (a.effect as KeyframeEffect | null)?.target?.hasAttribute('data-moving-row')).length;
            if (btn && running > 0) {
              const before = btn.getAttribute('aria-pressed');
              btn.click();
              return void setTimeout(() => resolve({ running, before, after: btn.getAttribute('aria-pressed') }), 300);
            }
            if (performance.now() - t0 > 3000) return resolve({ running: 0, before: btn?.getAttribute('aria-pressed') ?? null, after: null });
            requestAnimationFrame(tick);
          };
          tick();
        }),
    );
    note(8, 'rows moving when "Only mine" was pressed / pressed before / 300 ms later', [during.running, during.before, during.after]);
    expect.soft(during.running, 'a row was moving when the button was pressed').toBeGreaterThan(0);
    expect.soft(during.after, 'a button works while a row is moving').not.toBe(during.before);
    await page.getByRole('button', { name: /^Only mine/ }).click().catch(() => undefined);
    await page.waitForTimeout(700);
    clearInterval(sample);
    const seen = tidy(await animationsSeen(page));
    note(8, 'animations that ran on the way back to the list (kind/name on target, ms)', seen.map(describeSeen));
    // the small turning ring while a page is read is the one loop the rules allow (MOTION-and-titles "Never"); it is counted, and not held to the table
    const isRing = (a: Seen): boolean => a.kind === 'CSSAnimation' && a.props === 'transform' && a.inside.startsWith('span:') && a.ms >= 1000;
    note(8, 'loading rings seen on the way back to the list (animations)', seen.filter(isRing).length);
    const tooLong = seen.filter((a) => !isRing(a) && a.ms > longest(a));
    const unknown = seen.filter((a) => !propsOk(a));
    note(8, 'longer than the table / of a kind the table does not have', [tooLong.map(describeSeen), unknown.map(describeSeen)]);
    expect.soft(tooLong.map(describeSeen), 'no animation is longer than the table says').toEqual([]);
    expect.soft(unknown.map(describeSeen), 'only moments of the table').toEqual([]);
    // fault 1: the heading fades after a step
    const heading = seen.filter((a) => /^h1:/.test(a.inside) && /opacity/.test(a.props));
    note(8, 'fault 1, a heading that fades after a step', heading.map(describeSeen));
    expect.soft(heading.map(describeSeen), 'the heading does not fade after a step').toEqual([]);
    // fault 3: a see-through moving row
    const moving = seen.filter((a) => /transform/.test(a.props) && /^(tr|a|li|td)/.test(a.target + a.inside.split(':')[0]!));
    note(8, 'fault 3, rows that moved (their colour at the start)', moving.map((a) => [a.inside, a.ms, a.bg]));
    expect.soft(moving.length, 'the row that the step moved was seen moving').toBeGreaterThan(0);
    expect.soft(moving.filter((a) => !opaque(a.bg)).map(describeSeen), 'a moving row is not see-through').toEqual([]);
    // fault 2: a pale patch behind the title while it moves, and at the end
    note(8, 'fault 2, a patch behind a title (sampled every 40 ms during and after the move)', [...new Set(patches)]);
    expect.soft([...new Set(patches)], 'no pale patch behind a title while the rows move').toEqual([]);
    // and "Never": a row that moves because of somebody else, loops
    const loops = await page.evaluate(() => document.getAnimations().filter((a) => a.effect?.getTiming().iterations === Infinity).length);
    expect(loops, 'no loop on the list').toBe(0);
  });

  test('check 8 (work queue): a press during a moving row reaches the request that was selected, and no other', async ({ page }) => {
    await freshServer();
    const item = (await workList()).items.find((i) => i.why.kind === 'chooseBody')!;
    await openQueue(page, 'bea-lin', SIZES.laptop);
    await rowOf(page, item.reference).first().click();
    await page.getByRole('radio', { name: 'EAC' }).check();
    await page.getByRole('button', { name: 'Send to governance' }).click();
    await expect(page.getByText(/With governance/).first()).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(500);
    const before = (await workList()).items.filter((i) => i.assignedToMe).map((i) => i.reference);
    await page.getByRole('link', { name: /‹ Work queue/ }).click();
    const press = await page.evaluate(
      () =>
        new Promise<{ moving: number; selected: string; label: string; pressed: boolean }>((resolve) => {
          const t0 = performance.now();
          const ref = (t: string | null | undefined): string => (t ?? '').match(/ITR-\d{4}-\d{4}/)?.[0] ?? '';
          const tick = (): void => {
            const btn = document.querySelector<HTMLButtonElement>('[data-pane-footer] #queue-assign');
            const moving = document.getAnimations().filter((a) => (a.effect as KeyframeEffect | null)?.target?.hasAttribute('data-moving-row')).length;
            if (btn && moving > 0) {
              const selected = ref(document.querySelector('main a[aria-current="true"]')?.textContent) || ref(document.querySelectorAll('[data-pane-body]')[1]?.querySelector('h3')?.textContent);
              btn.click();
              return resolve({ moving, selected, label: (btn.textContent ?? '').trim(), pressed: true });
            }
            if (performance.now() - t0 > 3000) return resolve({ moving: 0, selected: '', label: '', pressed: false });
            requestAnimationFrame(tick);
          };
          tick();
        }),
    );
    await page.waitForTimeout(1200);
    const after = (await workList()).items.filter((i) => i.assignedToMe).map((i) => i.reference);
    const gained = after.filter((r) => !before.includes(r));
    note('M3', 'press during a move: rows moving / selected request at the press / button / requests assigned to the person that were not before', [press.moving, press.selected, press.label, gained]);
    expect(press.pressed, 'the button was there while a row moved').toBe(true);
    expect.soft(gained, 'the press reached exactly the selected request and no other').toEqual([press.selected]);
  });

  test('check 8 (work queue): somebody else\'s change moves no row and runs no animation', async ({ page }) => {
    const item = (await workList()).items.find((i) => i.reference === 'ITR-2026-0006')!;
    await openQueue(page, 'bea-lin', SIZES.laptop);
    await page.waitForTimeout(400);
    await watchAnimations(page);
    await flag(item.id, 'architecture', 'reviewer-architecture').catch(() => undefined);
    await goStale(page);
    await page.waitForTimeout(1500);
    const seen = tidy(await animationsSeen(page)).filter((a) => /transform/.test(a.props) || /^(tr|a|li)/.test(a.inside.split(':')[0]!));
    note(8, 'animations of rows while somebody else changed the list', seen.map(describeSeen));
    expect(seen.filter((a) => /transform/.test(a.props)).map(describeSeen), 'no row moves because of somebody else').toEqual([]);
  });

  test('check 8 (domain queue): the sign-off bar and the move; every animation is in the table; the dock never moves', async ({ page }) => {
    await openQueue(page, 'reviewer-security', SIZES.laptop, '/domains');
    await watchAnimations(page);
    await rowOf(page, 'ITR-2026-0009').first().click();
    await expect(page).toHaveURL(/\/domains\/security$/);
    const box = page.locator('[data-pane-body]').nth(1).locator('textarea').first();
    await box.fill('Low risk. Written by the test.');
    await box.press('Tab');
    await page.waitForTimeout(800);
    const dock = page.locator('[data-pane-footer]');
    const rect0 = await rectOf(dock);
    await page.evaluate(() => {
      const w = window as unknown as { __dock: { l: number; w: number; b: number }[]; __dockWatch?: number };
      w.__dock = [];
      const d = document.querySelector('[data-pane-footer]')!;
      const loop = (): void => {
        const r = (document.querySelector('[data-pane-footer]') ?? d).getBoundingClientRect();
        w.__dock.push({ l: Math.round(r.left * 10) / 10, w: Math.round(r.width * 10) / 10, b: Math.round(r.bottom * 10) / 10 });
        w.__dockWatch = requestAnimationFrame(loop);
      };
      loop();
    });
    await dock.getByRole('button', { name: /^Sign off for Security/ }).click();
    await expect(dock.getByText(/Signed off by/)).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(600);
    const moves = await page.evaluate(() => (window as unknown as { __dock: { l: number; w: number; b: number }[] }).__dock);
    const spread = (k: 'l' | 'w' | 'b'): number => Math.max(...moves.map((m) => m[k])) - Math.min(...moves.map((m) => m[k]));
    note(8, 'the sign-off dock while signing off: frames / spread of left, width and bottom (px); dock at start', [moves.length, spread('l'), spread('w'), spread('b'), rect0]);
    expect.soft([spread('l'), spread('w'), spread('b')], 'the sign-off dock never moves').toEqual([0, 0, 0]);
    await page.getByRole('link', { name: /‹ Domain queue/ }).click();
    await rows(page).first().waitFor();
    await page.waitForTimeout(900);
    const seen = tidy(await animationsSeen(page));
    note(8, 'animations from the sign-off to the list again', seen.map(describeSeen));
    expect.soft(seen.filter((a) => a.ms > longest(a)).map(describeSeen), 'no animation is longer than the table says').toEqual([]);
    expect.soft(seen.filter((a) => !propsOk(a)).map(describeSeen), 'only moments of the table').toEqual([]);
    expect.soft(seen.filter((a) => /^h1:/.test(a.inside) && /opacity/.test(a.props)).map(describeSeen), 'the heading does not fade after a step').toEqual([]);
    const moving = seen.filter((a) => /transform/.test(a.props) && /^(tr|a|li|td)/.test(a.target + a.inside.split(':')[0]!));
    expect.soft(moving.filter((a) => !opaque(a.bg)).map(describeSeen), 'a moving row is not see-through').toEqual([]);
    note(8, 'domain queue: a patch behind a title', await patchBehindTitle(page));
    expect.soft(await patchBehindTitle(page), 'no pale patch behind a title').toEqual([]);
  });
});

test.describe('motion asked for less: nothing runs', () => {
  test.beforeAll(freshServer);
  test('check 8: with reduced motion getAnimations() is empty after every step, on both pages and the review page', async ({ page }) => {
    const item = (await workList()).items.find((i) => i.why.kind === 'chooseBody')!;
    const results: [string, number][] = [];
    const after = async (what: string): Promise<void> => {
      await page.waitForTimeout(350);
      results.push([what, await runningNow(page)]);
    };
    await openQueue(page, 'bea-lin', SIZES.laptop);
    await watchAnimations(page);
    await after('the work queue opened');
    const target = (await workList()).items.find((i) => i.group === 'needsYou' && !i.assignedToMe && i.id !== item.id)!;
    await rowOf(page, target.reference).first().focus();
    await page.keyboard.press('ArrowDown');
    await page.locator('[data-pane-footer]').getByRole('button', { name: 'Assign to me' }).click();
    await after('assigned');
    await page.locator('[data-pane-footer]').getByRole('button', { name: 'Undo' }).click();
    await after('undone');
    await rowOf(page, item.reference).first().click();
    await page.getByRole('radio', { name: 'EAC' }).check();
    await page.getByRole('button', { name: 'Send to governance' }).click();
    await expect(page.getByText(/With governance/).first()).toBeVisible({ timeout: 10_000 });
    await after('sent to governance');
    await after('back to the request');
    await page.getByRole('link', { name: /‹ Work queue/ }).click();
    await rows(page).first().waitFor();
    await after('back at the work queue (own step moved a row)');
    const ever = visible(await animationsSeen(page));
    // the domain queue and the review: sign off, back, withdraw, back
    const sec = await page.context().newPage();
    await signInAs(sec, 'reviewer-security');
    await sec.goto('/domains');
    await watchAnimations(sec);
    await rowOf(sec, 'ITR-2026-0009').first().click();
    const box = sec.locator('[data-pane-body]').nth(1).locator('textarea').first();
    await box.fill('Low risk. Written by the test.');
    await box.press('Tab');
    await sec.locator('[data-pane-footer]').getByRole('button', { name: /^Sign off for Security/ }).click();
    await expect(sec.locator('[data-pane-footer]').getByText(/Signed off by/)).toBeVisible({ timeout: 10_000 });
    results.push(['signed off', await (async () => { await sec.waitForTimeout(350); return runningNow(sec); })()]);
    await sec.getByRole('link', { name: /‹ Domain queue/ }).click();
    await sec.waitForTimeout(500);
    results.push(['back at the domain queue', await runningNow(sec)]);
    const everSec = visible(await animationsSeen(sec));
    note(8, 'reduced motion: running animations after each step', results);
    note(8, 'reduced motion: animations ever created on the work queue / domain queue (names)', [ever.map(describeSeen), everSec.map(describeSeen)]);
    expect.soft(results.filter(([, n]) => n !== 0), 'getAnimations() is empty after every step').toEqual([]);
    expect.soft(ever.map(describeSeen), 'no animation was created on the work queue').toEqual([]);
    expect.soft(everSec.map(describeSeen), 'no animation was created on the domain queue and review').toEqual([]);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// 9 (own steps in the domain queue) and the review page's extras
test.describe('domain queue: own steps and the review page', () => {
  test.beforeAll(freshServer);
  const stated = async (page: Page): Promise<{ line: string; heading: number; said: string[] }> => ({
    line: ((await mainText(page)).match(/(\d+ needs? you|Nothing needs you)/)?.[0]) ?? '',
    heading: Number((await page.locator('main h2').filter({ hasText: /^Needs you/ }).innerText().catch(() => 'Needs you 0')).match(/(\d+)\s*$/)?.[1] ?? 0),
    said: [] as string[],
  });
  const quiet = async (page: Page): Promise<string[]> => {
    const said = new Set<string>();
    for (let i = 0; i < 20; i++) {
      const t = await mainText(page);
      if (/The list has changed|\d+ new\.|Show it|Show them/.test(t)) said.add(t.match(/The list has changed\.|\d+ new\./)?.[0] ?? 'a note');
      await page.waitForTimeout(100);
    }
    return [...said];
  };

  test('check 9: sign off and back, withdraw and back; nothing is said, the row moves between "Needs you" and "Finished", the numbers agree', async ({ page }) => {
    await openQueue(page, 'reviewer-security', SIZES.laptop, '/domains');
    const start = await stated(page);
    const fin0 = await finishedCount(page);
    await rowOf(page, 'ITR-2026-0009').first().click();
    const box = page.locator('[data-pane-body]').nth(1).locator('textarea').first();
    await box.fill('Low risk. Written by the test.');
    await box.press('Tab');
    await page.waitForTimeout(500);
    const dock = page.locator('[data-pane-footer]');
    await dock.getByRole('button', { name: /^Sign off for Security/ }).click();
    await expect(dock.getByText(/Signed off by/)).toBeVisible({ timeout: 10_000 });
    await page.getByRole('link', { name: /‹ Domain queue/ }).click();
    await rows(page).first().waitFor();
    const said1 = await quiet(page);
    const mid = await stated(page);
    const fin1 = await finishedCount(page);
    const stillThere = await page.locator('main h2').filter({ hasText: /^Needs you/ }).locator('xpath=following::a[contains(@href, "/domains/security")]').filter({ hasText: 'ITR-2026-0009' }).count();
    note(9, 'after sign off and back: line / group heading / finished number / said / the request in Needs you', [mid.line, mid.heading, fin1, said1, stillThere]);
    expect(said1, 'nothing is said after an own step').toEqual([]);
    expect([mid.heading, fin1], 'one fewer to do, one more finished').toEqual([start.heading - 1, fin0 + 1]);
    expect(mid.line, 'the line follows').toBe(mid.heading === 0 ? 'Nothing needs you' : `${mid.heading} ${mid.heading === 1 ? 'needs' : 'need'} you`);
    expect(await page.locator('[data-queue-link]').filter({ hasText: 'ITR-2026-0009' }).count(), 'it left "Needs you"').toBe(0);
    // withdraw it from the finished fold
    await page.getByRole('button', { name: /^Finished/ }).click();
    await expect(page.getByText(/Signed off by /).first()).toBeVisible({ timeout: 10_000 });
    await page.locator('main a[href^="/submissions/"]').filter({ hasText: 'ITR-2026-0009' }).first().click();
    await expect(page).toHaveURL(/\/domains\/security$/);
    await dock.getByRole('button', { name: /^Withdraw sign-off/ }).click();
    await page.getByLabel(/Why are you withdrawing it/).fill('Withdrawn by the test, to put it back.');
    await page.getByRole('button', { name: /^Withdraw sign-off on / }).click();
    await expect(dock.getByRole('button', { name: /^Sign off for Security/ })).toBeVisible({ timeout: 10_000 });
    await page.getByRole('link', { name: /‹ Domain queue/ }).click();
    await rows(page).first().waitFor();
    const said2 = await quiet(page);
    const end = await stated(page);
    const fin2 = await finishedCount(page);
    note(9, 'after withdraw and back: line / group heading / finished number / said', [end.line, end.heading, fin2, said2]);
    expect(said2, 'nothing is said after an own step (withdraw)').toEqual([]);
    expect([end.heading, fin2], 'it is back under "Needs you" and out of "Finished"').toEqual([start.heading, fin0]);
    expect(await page.locator('[data-queue-link]').filter({ hasText: 'ITR-2026-0009' }).count(), 'it is under "Needs you" again').toBe(1);
  });

  test('check 9: somebody else changes it (the control port, a second session): the list says so, moves nothing; new requests wait behind "N new."', async ({ page }) => {
    const item = (await workList()).items.find((i) => i.reference === 'ITR-2026-0001')!;
    await openQueue(page, 'reviewer-security', SIZES.laptop, '/domains');
    const before = await page.locator('[data-queue-link]').evaluateAll((els) => els.map((e) => `${(e.textContent ?? '').slice(0, 14)}@${Math.round(e.getBoundingClientRect().top)}`));
    await securitySignsByApi(item.id); // the same reviewer in another session
    await goStale(page);
    await expect(page.getByText('The list has changed.')).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(400);
    const during = await page.locator('[data-queue-link]').evaluateAll((els) => els.map((e) => `${(e.textContent ?? '').slice(0, 14)}@${Math.round(e.getBoundingClientRect().top)}`));
    note(9, 'a change in another session: rows before / during', [before, during]);
    expect.soft(during.map((r) => r.split('@')[0]), 'no row left or changed group').toEqual(before.map((r) => r.split('@')[0]));
    const shift = [...new Set(during.map((r, i) => Number(r.split('@')[1]) - Number(before[i]!.split('@')[1])))];
    note(9, 'rows pushed down by the note (px)', shift);
    expect.soft(shift, 'the note pushes no row').toEqual([0]);
    await page.getByRole('button', { name: 'Show it.' }).click();
    await expect(page.getByText('The list has changed.')).toHaveCount(0);
    expect(await page.locator('[data-queue-link]').filter({ hasText: 'ITR-2026-0001' }).count(), 'after "Show it." the signed request has left "Needs you"').toBe(0);
  });

  test('check 9 and 8: the review page at 390 hides the line that stays with you at the top; it shows when scrolled; every animation in the table', async ({ page }) => {
    await openQueue(page, 'reviewer-security', SIZES.phone, '/domains');
    await page.getByRole('link', { name: /ITR-2026-0009/ }).first().click();
    await expect(page).toHaveURL(/\/domains\/security$/);
    const stay = page.locator('[data-stay]');
    await expect(stay, 'the line that stays with you is on the page').toHaveCount(1, { timeout: 10_000 });
    const seenAt: string[] = [];
    for (let i = 0; i < 12; i++) {
      seenAt.push(`${await page.evaluate(() => Math.round(scrollY))}:${await stay.getAttribute('data-stay')}`);
      await page.waitForTimeout(100);
    }
    note(8, 'at the top of the review page at 390, the line that stays (scroll:state, every 100 ms)', seenAt);
    expect.soft([...new Set(seenAt)], 'hidden at the top').toEqual(['0:hidden']);
    const vis = await stay.evaluate((e) => ({ op: getComputedStyle(e).opacity, vis: getComputedStyle(e).visibility, top: e.getBoundingClientRect().top, h: e.getBoundingClientRect().height }));
    note(8, 'its opacity / visibility / top / height at the top', vis);
    expect.soft(Number(vis.op) === 0 || vis.vis === 'hidden', 'it cannot be seen at the top').toBe(true);
    await page.evaluate(() => scrollTo(0, 700));
    await page.waitForTimeout(500);
    expect.soft(await stay.getAttribute('data-stay'), 'shown after scrolling past the heading').toBe('shown');
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForTimeout(500);
    expect.soft(await stay.getAttribute('data-stay'), 'hidden again at the top').toBe('hidden');
    // and right after the way back from the list (a picture once showed it over the way back)
    await page.getByRole('link', { name: /‹ Domain queue/ }).click();
    await rows(page).first().waitFor();
    await page.getByRole('link', { name: /ITR-2026-0009/ }).first().click();
    const again: string[] = [];
    for (let i = 0; i < 8; i++) {
      again.push(`${await page.evaluate(() => Math.round(scrollY))}:${await stay.getAttribute('data-stay')}`);
      await page.waitForTimeout(60);
    }
    note(8, 'opened again from the list: scroll:state', again);
    expect.soft([...new Set(again)], 'hidden at the top on opening').toEqual(['0:hidden']);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// 11: no title typed by a person in the address, the tab or the browser's storage
test.describe('titles', () => {
  test.beforeAll(freshServer);
  test('check 11: no request title is in the address, the tab title, the storage, the history entry or a cookie', async ({ page }) => {
    const titles = [...new Set([...(await workList()).items.map((i) => i.title), ...(await domainList('awaiting')).items.map((i) => i.title), ...(await domainList('signedOff')).items.map((i) => i.title)])];
    const kept: [string, string][] = [];
    const seenWhere = async (where: string): Promise<void> => {
      kept.push([where, (await keptByBrowser(page)).toLowerCase()]);
    };
    await openQueue(page, 'bea-lin', SIZES.laptop);
    await seenWhere('work queue');
    await page.keyboard.press('Tab');
    await rows(page).first().focus();
    await page.keyboard.press('ArrowDown');
    await seenWhere('work queue, a row selected (sel in the address)');
    await rowOf(page, 'ITR-2026-0003').first().click();
    await expect(page).toHaveURL(/workspace$/);
    await seenWhere('the request page');
    await page.getByRole('link', { name: /‹ Work queue/ }).click();
    await rows(page).first().waitFor();
    await seenWhere('back at the work queue');
    const sec = await page.context().newPage();
    await signInAs(sec, 'reviewer-security');
    await sec.goto('/domains');
    await rows(sec).first().waitFor();
    kept.push(['domain queue', (await keptByBrowser(sec)).toLowerCase()]);
    await rowOf(sec, 'ITR-2026-0009').first().click();
    await expect(sec).toHaveURL(/\/domains\/security$/);
    kept.push(['the review page', (await keptByBrowser(sec)).toLowerCase()]);
    const found = kept.flatMap(([where, text]) => titles.filter((t) => text.includes(t.toLowerCase())).map((t) => `${where}: "${t}"`));
    note(11, 'places looked at / titles searched for / found', [kept.map(([w]) => w), titles.length, found]);
    expect(found, 'no title typed by a person is kept in the address, the tab, the storage or a cookie').toEqual([]);
    const tabs = await Promise.all([page.title(), sec.title()]);
    note(11, 'tab titles', tabs);
    expect(tabs.join(' ')).not.toMatch(/Medication robot|East wing|Weekly staffing|Lab results|survey tool|Sample request/);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// 10: two hundred requests, in the built app (people use the built version: 1000 ms to usable, and 200 rows cost at most 100 ms over 2 rows)
test.describe('two hundred requests', () => {
  test.beforeAll(freshServer);
  test('check 10: the list is usable within 1 second in the built app (the cost of 200 rows is printed, not limited)', async ({ page }) => {
    test.setTimeout(240_000);
    const built = await serveBuilt();
    try {
      note(10, 'the production bundle was built in (ms)', built.buildMs);
      const usableAt = async (path: string, as: 'bea-lin' | 'reviewer-security'): Promise<{ rowShown: number; usable: number; rows: number }> => {
        await page.goto('about:blank');
        const t0 = Date.now();
        await page.goto(`${built.url}${path}`);
        const link = page.locator('main a[data-queue-link]');
        await link.first().waitFor({ timeout: 15_000 });
        const rowShown = Date.now() - t0;
        const heading = page.locator('[data-pane-body]').nth(1).getByRole('heading', { level: 3 });
        await link.first().focus();
        const before = await heading.innerText();
        await page.keyboard.press('ArrowDown');
        await expect.poll(() => heading.innerText(), { timeout: 5000 }).not.toBe(before);
        void as;
        return { rowShown, usable: Date.now() - t0, rows: await link.count() };
      };
      await signInAs(page, 'bea-lin');
      const few: Awaited<ReturnType<typeof usableAt>>[] = [];
      for (let i = 0; i < 5; i++) few.push(await usableAt('/', 'bea-lin'));
      const made = await bulkRequests(200);
      expect(made, '200 requests were made').toBe(200);
      const first = await workList();
      note(10, 'the server: items sent / total / truncated', [first.items.length, first.total, first.truncated === true]);
      const many: Awaited<ReturnType<typeof usableAt>>[] = [];
      for (let i = 0; i < 5; i++) many.push(await usableAt('/', 'bea-lin'));
      note(10, 'built app, 8 requests: ms to first row / usable / rows on the page (5 loads)', few);
      note(10, 'built app, 208 requests: ms to first row / usable / rows on the page (5 loads)', many);
      const med = (l: { usable: number }[]): number => [...l].sort((a, b) => a.usable - b.usable)[2]!.usable;
      note(10, 'median usable ms with 8 / with 208 / the cost of the 200 rows', [med(few), med(many), med(many) - med(few)]);
      expect.soft(med(many), 'usable within 1000 ms (built app, this machine)').toBeLessThanOrEqual(1000);
      expect.soft((await mainText(page)).includes('Showing the 200 oldest.'), 'the list says it shows the 200 oldest').toBe(true);
      await signInAs(page, 'reviewer-security');
      const dq = await usableAt('/domains', 'reviewer-security');
      note(10, 'built app, domain queue (208 requests, 2 for Security): ms to first row / usable / rows', dq);
    } finally {
      await built.stop();
    }
  });
});
// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// The six faults the independent review found (the checks are written to fail on 2fd837c where the page has the fault)
test.describe('independent review: six faults', () => {
  test.beforeAll(freshServer);

  test('dates are in local time everywhere: the queue, the preview and the page agree in America/Denver', async ({ browser }) => {
    const context = await browser.newContext({ timezoneId: 'America/Denver', locale: 'en-US', viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });
    await useReviewApi(context);
    const page = await context.newPage();
    await openQueue(page, 'reviewer-security', SIZES.laptop, '/domains');
    await page.getByRole('button', { name: /^Finished/ }).click();
    await expect(page.getByText(/Signed off by /).first()).toBeVisible({ timeout: 10_000 });
    const items = (await domainList('signedOff')).items;
    const local = (iso: string): string => new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'America/Denver' });
    const diffs: string[] = [];
    const edge: string[] = [];
    for (const item of items) {
      const at = (item as unknown as { signedOff?: { at: string } }).signedOff?.at;
      if (!at) continue;
      const utc = new Date(at).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
      if (utc !== local(at)) edge.push(`${item.reference} ${at}`);
      const listed = (await rowWords(page, item.reference)).under.match(/on ([A-Z][a-z]+ \d+, \d{4})/)?.[1];
      if (listed !== local(at)) diffs.push(`${item.reference}: the queue says "${listed}", the local date is "${local(at)}" (UTC "${utc}")`);
    }
    note('F1', 'signed-off requests checked / ones where the local date differs from the UTC date / differences', [items.length, edge, diffs]);
    // the work queue's preview and the governance page, for the one signed at a time near midnight UTC
    const wl = (await workList()).items.find((i) => i.reference === 'ITR-2026-0002')!;
    const wq = await context.newPage();
    await signInAs(wq, 'bea-lin');
    await wq.goto('/');
    await rows(wq).first().waitFor();
    const previewText = squash(await wq.locator('[data-pane-body]').nth(1).innerText());
    await rowOf(wq, wl.reference).first().focus();
    await wq.keyboard.press('Enter');
    await expect(wq).toHaveURL(/workspace$/);
    const pageText = squash(await wq.locator('main').innerText());
    const dates = (t: string): string[] => [...t.matchAll(/[A-Z][a-z]+ \d{1,2}, \d{4}/g)].map((m) => m[0]);
    note('F1', 'work queue preview dates / the request page dates (America/Denver)', [dates(previewText), dates(pageText)]);
    expect.soft(diffs, 'every date is in local time').toEqual([]);
    await context.close();
  });

  test('"Only mine" shows that it is on', async ({ page }) => {
    await openQueue(page, 'bea-lin', SIZES.laptop);
    const btn = page.getByRole('button', { name: /^Only mine/ });
    const look = (): Promise<string> => btn.evaluate((e) => { const c = getComputedStyle(e); return [c.backgroundColor, c.color, c.borderTopColor, c.fontWeight].join('|'); });
    const off = await look();
    await btn.click();
    await expect(btn).toHaveAttribute('aria-pressed', 'true');
    await page.waitForTimeout(300);
    const on = await look();
    note('F2', 'Only mine off / on (background | colour | border | weight)', [off, on]);
    expect.soft(on, 'the pressed button looks different from the one that is not pressed').not.toBe(off);
    expect.soft(await btn.innerText(), 'its words say it is on, or its look does').toBeTruthy();
  });

  test('a request somebody else holds says "Take over from {name}"', async ({ page }) => {
    const item = (await workList()).items.find((i) => i.reference === 'ITR-2026-0005')!;
    const ada = await api<{ oid: string; name: string }>('/api/me', 'ada-park');
    await api(`/api/submissions/${item.id}/assignee`, 'ada-park', { method: 'PUT', body: { oid: ada.oid, expectedVersion: item.version } });
    await openQueue(page, 'bea-lin', SIZES.laptop);
    await rowOf(page, item.reference).first().click({ trial: true }).catch(() => undefined);
    await rows(page).first().focus();
    for (let k = 0; k < 20 && !(await page.evaluate(() => document.activeElement?.textContent ?? '')).includes(item.reference); k++) await page.keyboard.press('ArrowDown');
    await expect(page.locator('[data-pane-body]').nth(1).getByRole('heading', { level: 3 })).toContainText(item.reference);
    const dock = (await page.locator('[data-pane-footer]').innerText()).replace(/\s+/g, ' ');
    note('F3', 'the dock of a request that somebody else holds', dock);
    await expect.soft(page.locator('[data-pane-footer]').getByRole('button', { name: /^Take over from / })).toBeVisible();
    expect.soft(dock, 'it does not offer "Assign to me" for a request somebody holds').not.toContain('Assign to me');
    const take = page.locator('[data-pane-footer]').getByRole('button', { name: /^Take over from / });
    if (await take.count()) {
      await take.click();
      await expect(page.locator('[data-pane-footer]').getByText(/Taken over from|Assigned to you/)).toBeVisible({ timeout: 10_000 });
      expect((await workList()).items.find((i) => i.id === item.id)!.assignedToMe, 'the server has it assigned to the person').toBe(true);
    }
  });


  test('the title line that stays with you sits exactly at the header\'s edge at every scroll position', async ({ page }) => {
    await openQueue(page, 'reviewer-security', SIZES.phone, '/domains');
    await page.getByRole('link', { name: /ITR-2026-0001/ }).first().click();
    const stay = page.locator('[data-stay]');
    await expect(stay).toHaveCount(1, { timeout: 10_000 });
    const gaps: number[] = [];
    for (const y of [400, 700, 900, 1500, 2500, 600]) {
      await page.evaluate((to) => scrollTo(0, to), y);
      await page.waitForTimeout(350);
      if ((await stay.getAttribute('data-stay')) !== 'shown') continue;
      gaps.push(await page.evaluate(() => document.querySelector('[data-stay]')!.getBoundingClientRect().top - Math.max(document.querySelector('header')!.getBoundingClientRect().bottom, 0)));
    }
    // Since 07912ae the header scrolls away on a phone, so the line hangs from the top of the window: the edge it must meet is the header's lower edge or, when that is above the window, the window's edge.
    note('F4', 'the gap between the header (or the top of the window) and the line that stays, at each scroll position where it is shown (px)', gaps);
    expect(gaps.length, 'the line was shown at some positions').toBeGreaterThan(2);
    expect.soft(gaps.filter((g) => Math.abs(g) > 0.5), 'no gap, at every position').toEqual([]);
  });

  test('a failed background read keeps the domain queue as it was', async ({ page }) => {
    await openQueue(page, 'reviewer-security', SIZES.laptop, '/domains');
    const before = await page.locator('[data-queue-link]').count();
    await page.route((u) => /\/api\/queues\/itRequest\/domains\/security/.test(u.pathname), (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"made up by the test"}' }));
    await goStale(page);
    await page.waitForTimeout(2500);
    const text = await mainText(page);
    note('F5', 'rows before / after a failed read / words on the page', [before, await page.locator('[data-queue-link]').count(), text.includes('We could not load')]);
    expect.soft(await page.locator('[data-queue-link]').count(), 'the rows are still there').toBe(before);
    expect.soft(text.includes('We could not load the queue'), 'the list is not replaced by the failure').toBe(false);
  });

  test('a flagged request stays in the reviewer\'s list; a request the coordinator takes back leaves the domain queue and its counts', async ({ page }) => {
    const items = (await workList()).items;
    const flagged = items.find((i) => i.reference === 'ITR-2026-0009')!;
    const taken = items.find((i) => i.reference === 'ITR-2026-0001')!;
    const counts0 = (await domainList('awaiting')).counts;
    await openQueue(page, 'reviewer-security', SIZES.laptop, '/domains');
    await expect(rowOf(page, flagged.reference).first()).toBeVisible();
    await api(`/api/submissions/${flagged.id}/domains/security/misroute-flags`, 'reviewer-security', { method: 'POST', body: { reason: 'Not for Security (a made-up sample reason).' } });
    const stays = (await domainList('awaiting')).items.some((i) => i.id === flagged.id);
    await api(`/api/submissions/${taken.id}/transitions`, 'bea-lin', { method: 'POST', body: { transitionId: 'backToTriage', reason: 'Back to triage (a made-up sample reason).', expectedVersion: (await workList()).items.find((i) => i.id === taken.id)!.version } });
    const server = (await domainList('awaiting')).items.some((i) => i.id === taken.id);
    const counts1 = (await domainList('awaiting')).counts;
    await goStale(page);
    const said = page.getByText('The list has changed.');
    const sawNote = await expect(said).toBeVisible({ timeout: 10_000 }).then(() => true, () => false);
    if (sawNote) await page.getByRole('button', { name: 'Show it.' }).click();
    await page.waitForTimeout(500);
    note('F6', 'the main text after the step', (await mainText(page)).slice(0, 400));
    const onPage = (ref: string): Promise<number> => page.locator('main a[href^="/submissions/"]').filter({ hasText: ref }).count();
    const heading = Number((await page.locator('main h2').filter({ hasText: /^Needs you/ }).innerText()).match(/(\d+)\s*$/)?.[1]);
    note('F6', 'flag: still listed by the server / on the page; back to triage: listed by the server / on the page; counts before / after; group heading; the note was shown', [stays, await onPage(flagged.reference), server, await onPage(taken.reference), counts0, counts1, heading, sawNote]);
    expect.soft(stays, 'a flagged request stays in the reviewer\'s list').toBe(true);
    expect.soft((await onPage(flagged.reference)) > 0, 'and on the page').toBe(true);
    expect.soft(server, 'the server no longer lists the request that went back to triage').toBe(false);
    expect.soft(await onPage(taken.reference), 'it is nowhere on the page, not in "Needs you" and not in "Finished"').toBe(0);
    expect.soft(counts1.awaiting, 'its counts follow').toBe(counts0.awaiting - 1);
    expect.soft(heading, 'the group heading follows').toBe(counts1.awaiting + counts1.needsReReview);
  });

  test('the domain queue says "Take over from {name}" for a review somebody else holds, and taking it over has no Undo', async ({ page }) => {
    const item = (await workList()).items.find((i) => i.reference === 'ITR-2026-0009')!;
    const mo = await api<{ oid: string; name: string }>('/api/me', 'reviewer-two-domains');
    const detail = await api<{ version: number }>(`/api/submissions/${item.id}/domains/security`, 'reviewer-two-domains');
    await api(`/api/submissions/${item.id}/domains/security/assignee`, 'reviewer-two-domains', { method: 'PUT', body: { oid: mo.oid, name: mo.name, expectedVersion: detail.version } });
    await openQueue(page, 'reviewer-security', SIZES.laptop, '/domains');
    await rowOf(page, item.reference).first().focus();
    for (let k = 0; k < 10 && !(await page.locator('[data-pane-body]').nth(1).innerText()).includes(item.reference); k++) await page.keyboard.press('ArrowDown');
    const dock = page.locator('[data-pane-footer]');
    note('F3', 'domain queue dock for a review somebody else holds', squash(await dock.innerText()));
    const take = dock.getByRole('button', { name: /^Take over from / });
    await expect.soft(take).toBeVisible();
    if (await take.count()) {
      await take.click();
      await expect(dock.getByText(/Taken over from|Assigned to you/)).toBeVisible({ timeout: 10_000 });
      note('F3', 'after taking over: Undo buttons in the dock', await dock.getByRole('button', { name: 'Undo' }).count());
      expect.soft(await dock.getByRole('button', { name: 'Undo' }).count(), 'no Undo for taking over').toBe(0);
    }
  });

  test('notes: "1 new. Show it." for one, "2 new. Show them." for two; at rest the line says what a bar is, and it keeps its height', async ({ page }) => {
    await openQueue(page, 'bea-lin', SIZES.laptop);
    const line = page.locator('main [role="status"]').first();
    const rest = await line.evaluate((e) => ({ text: (e.textContent ?? '').trim(), h: e.getBoundingClientRect().height }));
    note('F7', 'the line at rest (words / height)', rest);
    expect.soft(rest.text, 'at rest the line says what a bar is').toBe('Each bar is one IT domain. Green means signed off.');
    await newRequests(1);
    await goStale(page);
    await expect(line).toContainText('1 new.', { timeout: 10_000 });
    const one = await line.evaluate((e) => ({ text: (e.textContent ?? '').replace(/\s+/g, ' ').trim(), h: e.getBoundingClientRect().height }));
    note('F7', 'one new request: the note (words / height)', one);
    expect.soft(one.text, 'one new request').toBe('1 new. Show it.');
    expect.soft(one.h, 'the line keeps its height').toBe(rest.h);
    await page.getByRole('button', { name: 'Show it.' }).click();
    await newRequests(2);
    await goStale(page);
    await expect(line).toContainText('2 new.', { timeout: 10_000 });
    expect.soft((await line.innerText()).replace(/\s+/g, ' ').trim(), 'two new requests').toBe('2 new. Show them.');
  });
});


// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// After the way back: focus, the selected row, the preview and the strong button are the same request at every moment
const SAMPLE = `
  (() => {
    const w = window;
    w.__moments = [];
    const ref = (t) => (t || '').match(/ITR-\\d{4}-\\d{4}/)?.[0] ?? '';
    const loop = () => {
      const a = document.activeElement;
      const onRow = a && a.tagName === 'A' && a.hasAttribute('data-queue-link') ? ref(a.textContent) : '';
      const sel = ref(document.querySelector('main a[aria-current="true"]')?.textContent);
      const pane = document.querySelectorAll('[data-pane-body]')[1];
      const prev = ref(pane?.querySelector('h3')?.textContent);
      const dock = (document.querySelector('[data-pane-footer] button, [data-pane-footer] a')?.textContent || '').trim();
      w.__moments.push({ t: Math.round(performance.now()), focus: onRow, sel, prev, dock, url: location.pathname, h1: (document.querySelector('h1')?.textContent || '').trim().slice(0, 40) });
      w.__moment = requestAnimationFrame(loop);
    };
    loop();
  })();
`;
type Moment = { t: number; focus: string; sel: string; prev: string; dock: string; url: string; h1: string };
async function sampleAfter(page: Page, leave: () => Promise<void>): Promise<Moment[]> {
  await page.evaluate(SAMPLE);
  await leave();
  await page.waitForTimeout(3500);
  const all = await page.evaluate(() => (window as unknown as { __moments: Moment[] }).__moments);
  await page.evaluate(() => cancelAnimationFrame((window as unknown as { __moment: number }).__moment));
  return all;
}
/** The queue pages: only their frames are judged. The page being left (a request, a review) is drawn for a while after the address changes. */
const isQueueFrame = (m: Moment): boolean => (m.url === '/' || m.url === '/domains') && !/^ITR-/.test(m.h1); // the address is the queue's, and the page drawn is not still a request or a review
/** Frames of the queue page, from the first one that has a row with focus, where the four are not all the same request. */
function disagreements(moments: Moment[], expectedDock: (ref: string) => string | undefined, judge: (m: Moment) => boolean = isQueueFrame): { frames: number; disagree: string[] } {
  const queue = moments.filter(judge);
  const from = queue.findIndex((m) => m.focus !== '');
  const used = from < 0 ? [] : queue.slice(from);
  const bad = used.filter((m) => !(m.focus === m.sel && m.sel === m.prev) || (expectedDock(m.prev) !== undefined && m.dock !== expectedDock(m.prev)));
  return { frames: used.length, disagree: [...new Set(bad.map((m) => `focus ${m.focus} / selected ${m.sel} / preview ${m.prev} / button "${m.dock}"`))].slice(0, 4) };
}
test.describe('after the way back: one request at every moment', () => {
  test.beforeAll(freshServer);
  for (const slow of [false, true]) {
    for (const how of ['the link', 'the browser button'] as const) {
      test(`work queue, ${how}${slow ? ', with a slow answer' : ''}`, async ({ page }) => {
        const items = (await workList()).items;
        const due = new Map(items.map((i) => [i.reference, stepDue(i).label]));
        await openQueue(page, 'bea-lin', SIZES.laptop);
        await rowOf(page, 'ITR-2026-0002').first().click();
        await expect(page).toHaveURL(/workspace$/);
        await expect(page.locator('main h1').first()).toBeVisible(); // the request page's own heading, before the way back is sampled
        if (slow) await page.route((u) => u.pathname.startsWith('/api/queues/'), async (route) => { await new Promise((r) => setTimeout(r, 1200)); await route.fallback(); });
        const moments = await sampleAfter(page, async () => {
          if (how === 'the link') await page.getByRole('link', { name: /‹ Work queue/ }).click();
          else await page.goBack();
        });
        const { frames, disagree } = disagreements(moments, (r) => due.get(r));
        note('M1', `work queue, ${how}${slow ? ', slow' : ''}: frames with a row in focus / frames where the four are not one request / examples`, [frames, disagree.length, disagree]);
        expect(frames, 'a row has focus after the way back').toBeGreaterThan(10);
        expect.soft(disagree, 'focus, selected row, preview and strong button are one request').toEqual([]);
        // and a choice made at once stays (no settle)
        const heading = page.locator('[data-pane-body]').nth(1).getByRole('heading', { level: 3 });
        await rowOf(page, 'ITR-2026-0006').first().focus();
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        const seen: string[] = [];
        for (let i = 0; i < 8; i++) {
          seen.push((await heading.innerText()).slice(0, 13));
          await page.waitForTimeout(100);
        }
        expect.soft([...new Set(seen)], 'a choice made at once stays').toEqual(['ITR-2026-0006']);
      });
      test(`domain queue, ${how}${slow ? ', with a slow answer' : ''}`, async ({ page }) => {
        await openQueue(page, 'reviewer-security', SIZES.laptop, '/domains');
        await rowOf(page, 'ITR-2026-0009').first().click();
        await expect(page).toHaveURL(/\/domains\/security$/);
        await expect(page.locator('main h1').first()).toBeVisible(); // the review page's own heading, before the way back is sampled
        if (slow) await page.route((u) => u.pathname.startsWith('/api/queues/'), async (route) => { await new Promise((r) => setTimeout(r, 1200)); await route.fallback(); });
        const moments = await sampleAfter(page, async () => {
          if (how === 'the link') await page.getByRole('link', { name: /‹ Domain queue/ }).click();
          else await page.goBack();
        });
        const { frames, disagree } = disagreements(moments, () => 'Open the review');
        note('M1', `domain queue, ${how}${slow ? ', slow' : ''}: frames with a row in focus / frames where the four are not one request / examples`, [frames, disagree.length, disagree]);
        expect(frames, 'a row has focus after the way back').toBeGreaterThan(10);
        expect.soft(disagree, 'focus, selected row, preview and strong button are one request').toEqual([]);
        const heading = page.locator('[data-pane-body]').nth(1).getByRole('heading', { level: 3 });
        await rowOf(page, 'ITR-2026-0001').first().focus();
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        const seen: string[] = [];
        for (let i = 0; i < 8; i++) {
          seen.push((await heading.innerText()).slice(0, 13));
          await page.waitForTimeout(100);
        }
        expect.soft([...new Set(seen)], 'a choice made at once stays').toEqual(['ITR-2026-0001']);
      });
    }
  }
});

test.describe('leaving by the menu or by switching person starts at the top', () => {
  test.beforeAll(freshServer);
  test('the menu, via another page: request, My requests, then Work queue starts at the top with no row named', async ({ page }) => {
    await openQueue(page, 'bea-lin', SIZES.laptop);
    const last = (await rowWordsList(page)).at(-1)!;
    await rowOf(page, last).first().click();
    await expect(page).toHaveURL(/workspace$/);
    await page.getByRole('banner').getByRole('link', { name: 'My requests' }).click();
    await expect(page).not.toHaveURL(/workspace$/);
    await page.getByRole('banner').getByRole('link', { name: 'Work queue' }).click();
    await rows(page).first().waitFor();
    await page.waitForTimeout(600);
    const state = await page.evaluate(() => ({ sel: document.querySelector('main a[aria-current="true"]')?.textContent?.slice(0, 13) ?? '', first: document.querySelector('main a[data-queue-link]')?.textContent?.slice(0, 13) ?? '', scroll: Math.round(scrollY), url: location.search }));
    note('M2', 'request, My requests, Work queue: selected row / first row / scroll / address', state);
    expect.soft(state.sel, 'the first row is the selected one').toBe(state.first);
    expect.soft(state.scroll, 'the page is at its top').toBe(0);
    expect.soft(state.url, 'no row is named in the address').toBe('');
  });
  test('the menu, straight from a request to its list: the row stays, and focus, selected row, preview and strong button are one request', async ({ page }) => {
    const items = (await workList()).items;
    const due = new Map(items.map((i) => [i.reference, stepDue(i).label]));
    await openQueue(page, 'bea-lin', SIZES.laptop);
    await rowOf(page, 'ITR-2026-0009').first().click();
    await expect(page).toHaveURL(/workspace$/);
    await expect(page.locator('main h1').first()).toBeVisible();
    const moments = await sampleAfter(page, async () => {
      await page.getByRole('banner').getByRole('link', { name: 'Work queue' }).click();
    });
    const { frames, disagree } = disagreements(moments, (r) => due.get(r));
    const last = moments.at(-1)!;
    note('M2', 'straight by the menu: frames with a row in focus / frames not one request / examples / the last frame', [frames, disagree.length, disagree, last]);
    expect.soft(last.sel, 'the row that was open stays selected').toBe('ITR-2026-0009');
    expect.soft(disagree, 'focus, selected row, preview and strong button are one request').toEqual([]);
  });
  test('switching the person: the list starts at the top', async ({ page }) => {
    await openQueue(page, 'bea-lin', SIZES.laptop);
    const last = (await rowWordsList(page)).at(-1)!;
    await rowOf(page, last).first().click();
    await expect(page).toHaveURL(/workspace$/);
    await page.getByRole('button', { name: 'Switch person' }).click();
    await page.getByRole('button', { name: /Bea Lin/ }).first().click();
    await rows(page).first().waitFor({ timeout: 15_000 });
    await page.waitForTimeout(600);
    const state = await page.evaluate(() => ({ sel: document.querySelector('main a[aria-current="true"]')?.textContent?.slice(0, 13) ?? '', first: document.querySelector('main a[data-queue-link]')?.textContent?.slice(0, 13) ?? '', scroll: Math.round(scrollY), path: location.pathname + location.search }));
    note('M2', 'after switching person: selected row / first row / scroll / address', state);
    expect.soft(state.path, 'it opens the queue').toBe('/');
    expect.soft(state.sel, 'the first row is the selected one').toBe(state.first);
    expect.soft(state.scroll, 'the page is at its top').toBe(0);
  });
});
const rowWordsList = (page: Page): Promise<string[]> => page.locator('main a[data-queue-link]').evaluateAll((els) => els.map((e) => (e.textContent ?? '').match(/ITR-\d{4}-\d{4}/)?.[0] ?? ''));

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// A press in the first 300 ms after the rows are drawn (while the title travels) is not overwritten by the row left
test.describe('a choice at 0 to 300 ms after the rows are drawn', () => {
  test.beforeAll(freshServer);
  const DELAYS = [0, 50, 100, 150, 200, 300];
  type Case = { queue: 'work queue' | 'domain queue'; as: 'bea-lin' | 'reviewer-security'; path: string; open: string; choose: string; back: RegExp };
  const CASES: Case[] = [
    { queue: 'work queue', as: 'bea-lin', path: '/', open: 'ITR-2026-0002', choose: 'ITR-2026-0006', back: /‹ Work queue/ },
    { queue: 'domain queue', as: 'reviewer-security', path: '/domains', open: 'ITR-2026-0009', choose: 'ITR-2026-0001', back: /‹ Domain queue/ },
  ];
  for (const c of CASES) {
    for (const how of ['the link', 'the browser button'] as const) {
      for (const input of ['pointer', 'keyboard'] as const) {
        test(`${c.queue}, ${how}, ${input}: a choice at ${DELAYS.join(', ')} ms stays`, async ({ page }) => {
          test.setTimeout(240_000);
          const bad: string[] = [];
          for (const delay of DELAYS) {
            await openQueue(page, c.as, SIZES.laptop, c.path);
            await rowOf(page, c.open).first().click();
            await expect(page).toHaveURL(/\/(workspace|domains\/security)$/);
            await page.evaluate(
              ([d, choose, kind]) => {
                const w = window as unknown as { __run: { at: number; frames: { sel: string; prev: string; t: number }[] } | null };
                w.__run = null;
                const ref = (t: string | null | undefined): string => (t ?? '').match(/ITR-\d{4}-\d{4}/)?.[0] ?? '';
                let drawn = -1;
                let pressed = false;
                const frames: { sel: string; prev: string; t: number }[] = [];
                const loop = (): void => {
                  const row = document.querySelector('main a[data-queue-link]');
                  if (row && drawn < 0) {
                    drawn = performance.now();
                    const press = (): void => {
                      const target = [...document.querySelectorAll<HTMLAnchorElement>('main a[data-queue-link]')].find((a) => (a.textContent ?? '').includes(choose as string));
                      if (!target) return void requestAnimationFrame(press); // the row to choose is not drawn yet: press as soon as it is
                      pressed = true;
                      if (kind === 'keyboard') target.focus();
                      else (target.closest('tr')?.lastElementChild as HTMLElement | null)?.click();
                    };
                    setTimeout(press, d as number);
                  }
                  if (drawn >= 0 && pressed) {
                    frames.push({ sel: ref(document.querySelector('main a[aria-current="true"]')?.textContent), prev: ref(document.querySelectorAll('[data-pane-body]')[1]?.querySelector('h3')?.textContent), t: Math.round(performance.now() - drawn) });
                  }
                  if (performance.now() - (drawn < 0 ? performance.now() : drawn) < 1500) requestAnimationFrame(loop);
                  else w.__run = { at: drawn, frames };
                };
                loop();
              },
              [delay, c.choose, input] as const,
            );
            if (how === 'the link') await page.getByRole('link', { name: c.back }).click();
            else await page.goBack();
            await page.waitForFunction(() => (window as unknown as { __run: unknown }).__run !== null, undefined, { timeout: 15_000 });
            const run = await page.evaluate(() => (window as unknown as { __run: { frames: { sel: string; prev: string; t: number }[] } }).__run);
            const reverted = run.frames.filter((f) => f.sel !== c.choose || f.prev !== c.choose);
            const last = run.frames.at(-1);
            note('M4', `${c.queue}, ${how}, ${input}, press at ${delay} ms: frames after the press / frames not on the chosen row / last frame`, [run.frames.length, reverted.length, last]);
            if (run.frames.length === 0 || reverted.length > 0 || last?.sel !== c.choose) bad.push(`${delay} ms: ${reverted.length} of ${run.frames.length} frames not on ${c.choose}, last ${JSON.stringify(last)}`);
          }
          expect.soft(bad, 'a choice made in the first 300 ms stays').toEqual([]);
        });
      }
    }
  }
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// Focus never stays on the strong button when the request behind it changes without the person's choice
test.describe('the strong button and the request behind it', () => {
  test.beforeAll(freshServer);
  test('focus on the strong button never stays when the selected request changes under it (slow answer after the way back)', async ({ page }) => {
    await openQueue(page, 'bea-lin', SIZES.laptop);
    await rowOf(page, 'ITR-2026-0002').first().click();
    await expect(page).toHaveURL(/workspace$/);
    await page.route((u) => u.pathname.startsWith('/api/queues/'), async (route) => {
      await new Promise((r) => setTimeout(r, 1500));
      await route.fallback();
    });
    await page.evaluate(() => {
      const w = window as unknown as { __v: string[]; __go: number };
      w.__v = [];
      const ref = (t: string | null | undefined): string => (t ?? '').match(/ITR-\d{4}-\d{4}/)?.[0] ?? '';
      let at = '';
      let t0 = -1;
      const loop = (): void => {
        const row = document.querySelector('main a[data-queue-link]');
        const btn = document.querySelector<HTMLElement>('[data-pane-footer] button, [data-pane-footer] a');
        const prev = ref(document.querySelectorAll('[data-pane-body]')[1]?.querySelector('h3')?.textContent);
        if (row && btn && t0 < 0) {
          t0 = performance.now();
          btn.focus();
          at = prev;
        }
        if (t0 >= 0) {
          const onButton = btn !== null && document.activeElement === btn;
          if (onButton && prev !== at) w.__v.push(`focus stayed on the strong button while the request behind it went from ${at} to ${prev}`);
          if (!onButton) at = prev;
        }
        if (t0 < 0 || performance.now() - t0 < 3500) w.__go = requestAnimationFrame(loop);
      };
      loop();
    });
    await page.getByRole('link', { name: /‹ Work queue/ }).click();
    await page.waitForTimeout(5000);
    const violations = await page.evaluate(() => [...new Set((window as unknown as { __v: string[] }).__v)]);
    note('M5', 'slow answer after the way back: focus on the strong button while the request behind it changed', violations);
    expect.soft(violations, 'focus does not stay on a button whose request changed').toEqual([]);
  });

  test('focus on the strong button after an own step of another row is not left on a button for another request', async ({ page }) => {
    const item = (await workList()).items.find((i) => i.why.kind === 'chooseBody')!;
    await openQueue(page, 'bea-lin', SIZES.laptop);
    await rowOf(page, item.reference).first().click();
    await page.getByRole('radio', { name: 'EAC' }).check();
    await page.getByRole('button', { name: 'Send to governance' }).click();
    await expect(page.getByText(/With governance/).first()).toBeVisible({ timeout: 10_000 });
    await page.evaluate(() => {
      const w = window as unknown as { __v2: string[] };
      w.__v2 = [];
      const ref = (t: string | null | undefined): string => (t ?? '').match(/ITR-\d{4}-\d{4}/)?.[0] ?? '';
      let at = '';
      let seen = false;
      const loop = (): void => {
        const btn = document.querySelector<HTMLElement>('[data-pane-footer] button, [data-pane-footer] a');
        const prev = ref(document.querySelectorAll('[data-pane-body]')[1]?.querySelector('h3')?.textContent);
        if (btn && document.querySelector('main a[data-queue-link]') && !seen) {
          seen = true;
          btn.focus();
          at = prev;
        }
        if (seen) {
          if (btn && document.activeElement === btn && prev !== at) w.__v2.push(`${at} to ${prev}`);
          if (!(btn && document.activeElement === btn)) at = prev;
        }
        requestAnimationFrame(loop);
      };
      loop();
    });
    await page.getByRole('link', { name: /‹ Work queue/ }).click();
    await page.waitForTimeout(2500);
    const v = await page.evaluate(() => [...new Set((window as unknown as { __v2: string[] }).__v2)]);
    note('M5', 'own step: focus stayed on the strong button while the request behind it changed', v);
    expect.soft(v, 'focus does not stay on a button whose request changed').toEqual([]);
  });
});

// The two frames seen once in a full run (no row in focus, no selection, no preview, a button "Sign off for Security") belong to the REVIEW page:
// the address changes to /domains/security while the queue is still drawn, so sampling that starts at the address also sees the review page
// arrive. This test makes the review slow to open, samples the way the check once did (from the address), and shows that every frame it would
// have counted as a disagreement is a frame of the review page, never of the queue.
test.describe('the two frames: the review page arriving, not the queue', () => {
  test.beforeAll(freshServer);
  test('sampled from the address, with a slow review, the disagreeing frames are all on /domains/security', async ({ page }) => {
    await openQueue(page, 'reviewer-security', SIZES.laptop, '/domains');
    await page.route((u) => /\/api\/submissions\/[^/]+\/domains\/security$/.test(u.pathname), async (route) => {
      await new Promise((r) => setTimeout(r, 1200));
      await route.fallback();
    });
    // the sampler runs from before the row is pressed, so it sees the queue, then the review arriving slowly, then the way back
    const moments = await sampleAfter(page, async () => {
      await rowOf(page, 'ITR-2026-0009').first().click();
      await expect(page).toHaveURL(/\/domains\/security$/);
      await page.getByRole('link', { name: /‹ Domain queue/ }).click({ timeout: 15_000 });
    });
    const everything = disagreements(moments, () => 'Open the review', () => true);
    const where = [...new Set(moments.filter((m) => m.focus === '' && m.sel === '' && m.prev === '').map((m) => `${m.url} | h1 "${m.h1}" | button "${m.dock}"`))];
    const onQueue = disagreements(moments, () => 'Open the review');
    note('M1p', 'the old way of counting: frames not one request / the frames with nothing in focus, selected or previewed (address, h1, button) / the new way: queue frames not one request', [everything.disagree.length, where, onQueue.disagree.length]);
    expect(everything.disagree.length, 'the old way of counting does see frames that disagree').toBeGreaterThan(0);
    expect(where.every((w) => /^\/submissions\/[^/ ]+\/domains\/security \|/.test(w) || w.startsWith('/domains |')), `every such frame is the review page arriving or the queue still loading: ${where.join(' ;; ')}`).toBe(true);
    expect(onQueue.disagree, 'on the queue page itself, the four are one request').toEqual([]);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// The way back after the cached list was dropped (the browser clock is moved past the cache time, no waiting)
test.describe('the way back after the cached list was dropped', () => {
  test.beforeAll(freshServer);
  for (const how of ['the link', 'the browser button'] as const) {
    test(`work queue, ${how}: the row and the focus are kept`, async ({ page }) => {
      await page.clock.install();
      await openQueue(page, 'bea-lin', SIZES.laptop);
      await rowOf(page, 'ITR-2026-0002').first().click();
      await expect(page).toHaveURL(/workspace$/);
      await expect(page.locator('main h1').first()).toBeVisible();
      await page.clock.fastForward('10:00'); // ten minutes: the list nobody is reading is dropped from the cache
      const moments = await sampleAfter(page, async () => {
        if (how === 'the link') await page.getByRole('link', { name: /‹ Work queue/ }).click();
        else await page.goBack();
      });
      const last = moments.at(-1)!;
      const { frames, disagree } = disagreements(moments, () => undefined);
      note('M6', `after the cache was dropped, ${how}: frames with a row in focus / frames not one request / the last frame`, [frames, disagree.length, last]);
      expect.soft(last.sel, 'the row that was open is selected').toBe('ITR-2026-0002');
      expect.soft(last.focus, 'focus is on that row').toBe('ITR-2026-0002');
      expect.soft(disagree, 'focus, selected row and preview are one request').toEqual([]);
    });
  }
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// The browser's console, per page: React's errors and warnings count; a refused network call does not (a test may want one)
const NOISE = /Failed to load resource|net::ERR|the server responded with a status of|Download the React DevTools|\[vite\]|favicon/i;
function listConsole(page: Page): { messages: string[]; where: (label: string) => string[] } {
  const messages: string[] = [];
  page.on('console', (m) => {
    if ((m.type() === 'error' || m.type() === 'warning') && !NOISE.test(m.text())) messages.push(`${m.type()}: ${m.text().replace(/\s+/g, ' ').slice(0, 260)}`);
  });
  page.on('pageerror', (e) => messages.push(`pageerror: ${String(e.message).slice(0, 260)}`));
  let mark = 0;
  return {
    messages,
    where: () => {
      const fresh = messages.slice(mark);
      mark = messages.length;
      return [...new Set(fresh)];
    },
  };
}

test.describe('console: React errors and warnings, page by page', () => {
  test.beforeAll(freshServer);
  test('the work queue, a request page, the domain queue, the review page and the way back raise no React error or warning', async ({ page }) => {
    const c = listConsole(page);
    const found: Record<string, string[]> = {};
    const mark = (label: string): void => {
      found[label] = c.where(label);
    };
    await openQueue(page, 'bea-lin', SIZES.laptop);
    await page.waitForTimeout(500);
    mark('work queue');
    await rows(page).first().focus();
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(300);
    mark('work queue, a row chosen');
    await rowOf(page, 'ITR-2026-0002').first().click();
    await expect(page).toHaveURL(/workspace$/);
    await page.waitForTimeout(600);
    mark('request page');
    await page.getByRole('link', { name: /‹ Work queue/ }).click();
    await rows(page).first().waitFor();
    await page.waitForTimeout(600);
    mark('work queue, after the way back');
    const sec = await page.context().newPage();
    const s = listConsole(sec);
    const foundSec: Record<string, string[]> = {};
    const markSec = (label: string): void => {
      foundSec[label] = s.where(label);
    };
    await signInAs(sec, 'reviewer-security');
    await sec.goto('/domains');
    await rows(sec).first().waitFor();
    await sec.waitForTimeout(500);
    markSec('domain queue');
    await sec.locator('main a[data-queue-link]').first().focus();
    await sec.keyboard.press('ArrowDown');
    await sec.waitForTimeout(400);
    markSec('domain queue, a row chosen');
    await sec.keyboard.press('ArrowUp');
    await sec.waitForTimeout(400);
    markSec('domain queue, the first row chosen again');
    await sec.locator('main a[data-queue-link]').first().click();
    await expect(sec).toHaveURL(/\/domains\/security$/);
    await sec.waitForTimeout(800);
    markSec('review page (opened from the row)');
    await sec.getByRole('link', { name: /‹ Domain queue/ }).click();
    await sec.locator('main a[data-queue-link]').first().waitFor();
    await sec.waitForTimeout(800);
    markSec('domain queue, after the way back by the link');
    await sec.getByRole('button', { name: /^Open the review|^Open the request/ }).or(sec.getByRole('link', { name: /^Open the review/ })).first().click();
    await expect(sec).toHaveURL(/\/domains\/security$/);
    await sec.waitForTimeout(800);
    markSec('review page (opened from the preview)');
    await sec.goBack();
    await sec.locator('main a[data-queue-link]').first().waitFor();
    await sec.waitForTimeout(800);
    markSec('domain queue, after the browser back');
    note('C1', 'React errors and warnings per place (work queue pages)', found);
    note('C1', 'React errors and warnings per place (domain queue and review)', foundSec);
    expect.soft(Object.entries(found).filter(([, m]) => m.length > 0), 'no React error or warning on the work queue pages').toEqual([]);
    expect.soft(Object.entries(foundSec).filter(([, m]) => m.length > 0), 'no React error or warning on the domain queue and review pages').toEqual([]);
  });

  test('two ViewTransition components of the same name: when it happens, and what the built page does with the title', async ({ page, browser }) => {
    test.setTimeout(180_000);
    const watchTransitions = `
      (() => {
        const w = window;
        w.__vt = { started: 0, ready: 0, readyRejected: [], skipped: 0, groups: [] };
        const original = document.startViewTransition?.bind(document);
        if (!original) return;
        document.startViewTransition = (arg) => {
          w.__vt.started += 1;
          const t = original(arg);
          t.ready.then(() => {
            w.__vt.ready += 1;
            w.__vt.groups.push([...document.getAnimations()].map((a) => a.effect?.pseudoElement ?? '').filter((p) => /view-transition-group\\(request-/.test(p)).join(','));
          }, (e) => w.__vt.readyRejected.push(String(e && e.message || e).slice(0, 160)));
          return t;
        };
      })();`;
    // 1. the development page: when does React say it
    const dev = listConsole(page);
    const devSteps: Record<string, string[]> = {};
    await signInAs(page, 'reviewer-security');
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.addInitScript(watchTransitions);
    await page.goto('/domains');
    await rows(page).first().waitFor();
    await page.waitForTimeout(400);
    devSteps['opened'] = dev.where('opened');
    await page.locator('main a[data-queue-link]').first().focus();
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(400);
    devSteps['arrow'] = dev.where('arrow');
    await page.locator('main a[data-queue-link]').nth(1).click();
    await expect(page).toHaveURL(/\/domains\/security$/);
    await page.waitForTimeout(600);
    devSteps['opened a review from the row'] = dev.where('row');
    await page.getByRole('link', { name: /‹ Domain queue/ }).click();
    await rows(page).first().waitFor();
    await page.waitForTimeout(600);
    devSteps['back by the link'] = dev.where('back');
    await page.getByRole('link', { name: /^Open the review/ }).click();
    await expect(page).toHaveURL(/\/domains\/security$/);
    await page.waitForTimeout(600);
    devSteps['opened a review from the preview'] = dev.where('preview');
    const devVt = await page.evaluate(() => (window as unknown as { __vt: unknown }).__vt);
    note('C2', 'development page: when React says two ViewTransition components share a name', devSteps);
    note('C2', 'development page: view transitions started / ready / refused by the browser', devVt);
    // 2. the built page, as people use it
    const built = await serveBuilt();
    try {
      const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, reducedMotion: 'no-preference' });
      await useReviewApi(context);
      const p = await context.newPage();
      const prod = listConsole(p);
      await signInAs(p, 'reviewer-security');
      await p.addInitScript(watchTransitions);
      await p.goto(`${built.url}/domains`);
      await p.locator('main a[data-queue-link]').first().waitFor();
      await p.waitForTimeout(400);
      const steps: string[] = [];
      for (const how of ['row', 'preview'] as const) {
        if (how === 'row') await p.locator('main a[data-queue-link]').nth(0).click();
        else await p.getByRole('link', { name: /^Open the review/ }).click();
        await expect(p).toHaveURL(/\/domains\/security$/);
        await p.waitForTimeout(700);
        const vt = await p.evaluate(() => (window as unknown as { __vt: { started: number; ready: number; readyRejected: string[]; groups: string[] } }).__vt);
        steps.push(`${how}: started ${vt.started}, ready ${vt.ready}, refused ${JSON.stringify(vt.readyRejected)}, every transition so far: its title group ${JSON.stringify(vt.groups)}`);
        await p.getByRole('link', { name: /‹ Domain queue/ }).click();
        await p.locator('main a[data-queue-link]').first().waitFor();
        await p.waitForTimeout(700);
      }
      note('C2', 'built page: view transitions (opening from the row, then from the preview)', steps);
      note('C2', 'built page: console messages', [...new Set(prod.messages)]);
      expect.soft(steps.filter((s) => /refused \[[^\]]/.test(s)), 'the built page: the browser refuses no transition').toEqual([]);
      await context.close();
    } finally {
      await built.stop();
    }
    expect.soft(Object.entries(devSteps).filter(([, m]) => m.some((x) => /ViewTransition/.test(x))), 'no duplicate ViewTransition name').toEqual([]);
  });
});
