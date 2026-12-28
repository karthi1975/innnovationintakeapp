// ARCH-evidence-desk T19: browser acceptance of the new IT domain review page, in real Chrome, with the scripted model (never a real AI).
// The server is backend/test/browser/domainReviewServer.ts: the front-door sample requests, a scripted model, nothing outside this machine.
// Every check writes what it measured to .artifacts/domainReview-measurements.json, so a pass says how much room there was.
// Check numbers are those of "T19 checks" in docs/architecture/ARCH-evidence-desk.md. Tests run in order and later ones may rely on
// what earlier ones did to the sample data (a draft made, a sign-off given): the ones that change a request's state come last.
import AxeBuilder from '@axe-core/playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { findSamples, settle, signInAs } from './support/app.ts';
import { measure, WIDTHS } from './support/measure.ts';
import { readFileSync } from 'node:fs';
import {
  borderCount,
  DOMAINS,
  firstQuestion,
  footer,
  inside,
  openReview,
  rectOf,
  type Rect,
  requestId,
  span,
  requestPane,
  REVIEW_API,
  REVIEWERS,
  scriptAi,
  setAiSwitch,
  startReviewApi,
  useReviewApi,
  VIEWS,
  workPane,
  yellowFills,
  type Domain,
} from './support/domainReview.ts';

const ART = fileURLToPath(new URL('./.artifacts/', import.meta.url));
const MEASURED: Record<string, unknown[]> = {};
/** Records a measured number for a check (kept in the report file, and printed). */
const note = (check: number, what: string, value: unknown): void => {
  (MEASURED[`check ${check}`] ??= []).push({ what, value });
  console.log(`check ${check}: ${what} = ${JSON.stringify(value)}`);
};

const ROBOT = 'ITR-2026-0001';
const SHOW = /Show(n)? in the request/;
const QUOTE = 'Nurses walk long distances to fetch medications';
const LONG_QUOTE_START = 'Visitors to the new east wing cannot tell which lift';
const draftButton = (page: Page): Locator => page.getByRole('button', { name: 'Draft answers with AI' });
const briefCard = (page: Page): Locator => page.locator('[data-ai-state]').filter({ hasText: 'A robot would carry medicine' });
const answerCard = (page: Page): Locator => page.locator('[data-ai-state]').filter({ hasNotText: 'A robot would carry medicine' }).first();
const signOffButton = (page: Page, domain: Domain): Locator => page.getByRole('button', { name: new RegExp(`^Sign off for ${label(domain)}`) });
const LABELS: Record<Domain, string> = { security: 'Security', compliance: 'Compliance', legal: 'Legal', architecture: 'Architecture', data: 'Data', applications: 'Applications / Portfolio', innovation: 'Innovation', ai: 'AI', projectManagement: 'Project Management' };
const label = (d: Domain): string => LABELS[d];

const ids: Record<string, string> = {};
let stopApi: () => void = () => undefined;

// a check that cannot find what it waits for should say so soon, not after a minute
test.describe.configure({ timeout: 40_000 });

test.beforeAll(async () => {
  mkdirSync(ART, { recursive: true });
  stopApi = await startReviewApi();
  for (const d of DOMAINS) ids[`${d}/${ROBOT}`] = await requestId(d, ROBOT);
  ids['security/ITR-2026-0009'] = await requestId('security', 'ITR-2026-0009');
  ids['data/ITR-2026-0009'] = await requestId('data', 'ITR-2026-0009');
});
test.afterAll(() => {
  stopApi();
  writeFileSync(`${ART}domainReview-measurements.json`, `${JSON.stringify(MEASURED, null, 2)}\n`);
});
test.beforeEach(async ({ context }) => {
  await useReviewApi(context);
});

const robot = (d: Domain): string => ids[`${d}/${ROBOT}`]!;

/** Opens a domain's page on the Medication robot request. */
const open = (page: Page, d: Domain, size: readonly [number, number]): Promise<void> => openReview(page, d, robot(d), size);

/** Makes the scripted model draft for the page's domain and waits until a card is on the page. */
/** The brief point of Compliance: drawn already when the page opens, else asked for once (the AI is scripted, so the same words come back). */
/** The first box in the work pane that takes words, and the caption under it. */
async function firstTextBox(page: Page): Promise<{ box: Rect; caption: Rect | null } | null> {
  return page.evaluate(() => {
    const pane = document.querySelectorAll('[data-pane-body]')[1]!;
    const ta = pane.querySelector('textarea');
    if (!ta) return null;
    const r = (b: DOMRect) => ({ top: b.top, bottom: b.bottom, left: b.left, right: b.right, height: b.height, width: b.width });
    const walker = document.createTreeWalker(pane, NodeFilter.SHOW_TEXT);
    let caption: DOMRect | null = null;
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const i = (n.textContent ?? '').indexOf('Do not enter patient details.');
      if (i < 0) continue;
      const range = document.createRange();
      range.setStart(n, i);
      range.setEnd(n, i + 'Do not enter patient details.'.length);
      const b = range.getBoundingClientRect();
      if (b.top >= ta.getBoundingClientRect().bottom - 1) { caption = b; break; }
    }
    return { box: r(ta.getBoundingClientRect()), caption: caption ? r(caption) : null };
  });
}

async function ensureBrief(page: Page): Promise<void> {
  const there = await briefCard(page).waitFor({ timeout: 4000 }).then(() => true, () => false);
  if (there) return;
  console.log('note: the brief point was not on the page at opening; asking for it again');
  await scriptAi('both');
  await draftAndWait(page);
  await briefCard(page).waitFor();
}

async function draftAndWait(page: Page): Promise<void> {
  await draftButton(page).click();
  await page.locator('[data-ai-state]').first().waitFor({ timeout: 30_000 });
}

// ---------------------------------------------------------------------------------------------------------------------------------------
test.describe('on opening', () => {
  for (const [name, size] of [['1366 x 768', VIEWS.laptop], ['1440 x 900', VIEWS.desk]] as const) {
    test(`checks 11, 12, 18, 19: all nine IT domains at ${name}`, async ({ page }) => {
      test.setTimeout(120_000);
      for (const d of DOMAINS) {
        await open(page, d, size);
        const q = await firstQuestion(page);
        const win = size[1];
        // 11: the label and the whole box (a choice: its first option) are inside the visible part of the work pane, with no scroll and no press.
        expect(await page.evaluate(() => document.querySelectorAll('[data-pane-body]')[1]!.scrollTop), `${d}: nothing scrolled`).toBe(0);
        expect(inside(q.label, q.pane), `${d}: the label of the first required question is in the pane (label ${q.label.top}..${q.label.bottom}, pane ${q.pane.top}..${q.pane.bottom})`).toBe(true);
        const target = q.boxIsText ? q.box : q.firstOption!;
        expect(inside(target, q.pane), `${d}: ${q.boxIsText ? 'the whole box' : 'the first option'} is in the pane (${target.top}..${target.bottom}, pane ${q.pane.top}..${q.pane.bottom})`).toBe(true);
        note(11, `${d} at ${name}: room left under the ${q.boxIsText ? 'box' : 'first option'} (px)`, Math.round(q.pane.bottom - target.bottom));
        // 18: the caption is on screen under the first box, whole (text boxes only: a choice has no box to type patient details in)
        // 18: the caption is under the first box where people type words. A money, number or date box needs no such line, so for a domain
        // that starts with one (Applications / Portfolio) the first text box is looked at instead.
        const typed = q.boxIsText && d !== 'applications' ? { box: q.box, caption: q.caption } : await firstTextBox(page);
        if (typed) {
          expect(typed.caption, `${d}: "Do not enter patient details." is on the page`).not.toBeNull();
          expect(typed.caption!.top, `${d}: the caption is under the box`).toBeGreaterThanOrEqual(typed.box.bottom - 1);
          // whole in view only under the first question's own box; a text box further down (a domain that opens on a choice or a money box) may be below the fold
          if (q.boxIsText && d !== 'applications') expect(inside(typed.caption!, q.pane), `${d}: the caption is whole inside the pane`).toBe(true);
          note(18, `${d} at ${name}: caption below the box by (px)`, Math.round(typed.caption!.top - typed.box.bottom));
        }
        // 12: "Why <Domain> was asked", the badge, Assign to me and the flag are in view
        const why = page.getByRole('heading', { name: `Why ${label(d)} was asked` });
        const badge = page.getByText('Needed', { exact: true }).or(page.getByText('To check', { exact: true })).or(page.getByText('Also needed', { exact: true })).or(page.getByText('Changed by hand', { exact: true })).first();
        const assign = page.getByRole('button', { name: /^Assign to me, / });
        const flag = page.getByRole('button', { name: /Flag as misrouted/ });
        for (const [what, el] of [['the "Why" heading', why], ['the badge', badge], ['Assign to me', assign], ['the flag button', flag]] as const) {
          const r = await rectOf(el);
          expect(inside(r, q.pane), `${d}: ${what} is in the work pane`).toBe(true);
          expect(r.bottom, `${d}: ${what} is in the window`).toBeLessThanOrEqual(win);
        }
        // 19: while blocked, the words name nothing that is not on the page
        const words = (await footer(page).innerText()).replace(/\s+/g, ' ');
        const required = await page.evaluate(() => [...document.querySelectorAll('[data-pane-body]')[1]!.querySelectorAll('[data-question-id]')].filter((e) => /\(required\)/.test(e.textContent ?? '')).length);
        const plural = /answer the required questions above\./i.test(words);
        expect(words, `${d}: the blocked words`).toMatch(/First, answer the (required questions|question) above\./);
        expect.soft(plural, `${d}: "questions" only when there is more than one required question on the page (${required})`).toBe(required > 1);
        expect(words, `${d}: the old words that name a hidden heading are gone`).not.toContain('questions answered');
        expect(words, `${d}: no requirement name`).not.toContain(`${label(d)} questions`);
        note(19, `${d}: required questions on the page / words`, [required, words.match(/First, answer[^.]*\./)![0]]);
      }
    });
  }

  test('checks 11 and 12 at 1024 x 660 for Security with a reason of three rules; the whole reason is one press away, by mouse and by keyboard', async ({ page }) => {
    await open(page, 'security', VIEWS.edge);
    const q = await firstQuestion(page);
    expect.soft(inside(q.label, q.pane) && inside(q.box, q.pane), `label ${span(q.label)} and box ${span(q.box)} in the pane ${span(q.pane)} at 1024 x 660`).toBe(true);
    note(11, 'security at 1024 x 660: room left under the box (px)', Math.round(q.pane.bottom - q.box.bottom));
    const fold = page.getByText('Read the reasons (3)');
    await expect(fold, 'the reason is three rules').toBeVisible();
    const items = page.locator('[data-pane-body]').nth(1).locator('li').filter({ hasText: /\w{5}/ });
    // mouse: one click
    await fold.click();
    await expect(page.locator('details[open] li').first()).toBeVisible();
    const countOpen = await page.locator('details[open] ul li').count();
    expect(countOpen).toBe(3);
    // keyboard: Tab to the fold, one Enter
    await openReview(page, 'security', robot('security'), VIEWS.edge);
    let tabs = 0;
    for (; tabs < 40; tabs++) {
      await page.keyboard.press('Tab');
      if ((await page.evaluate(() => (document.activeElement?.textContent ?? '').trim())).startsWith('Read the reasons (3)')) break;
    }
    expect(tabs, 'the fold is reached with Tab').toBeLessThan(40);
    await page.keyboard.press('Enter');
    await expect(page.locator('details[open] ul li')).toHaveCount(3);
    note(12, 'tab presses from the page start to the reasons fold, then one Enter', tabs + 1);
    void items;
  });
});

// ---------------------------------------------------------------------------------------------------------------------------------------
test.describe('Security added by AI, with a quote of 300 characters', () => {
  test('checks 11, 17, 6: opens with the question in view; at most two lines of the quote; one press shows the rest', async ({ page }) => {
    for (const [name, size] of [['1366 x 768', VIEWS.laptop], ['1440 x 900', VIEWS.desk]] as const) {
      await openReview(page, 'security', ids['security/ITR-2026-0009']!, size);
      const q = await firstQuestion(page);
      expect.soft(inside(q.label, q.pane) && inside(q.box, q.pane), `${name}: label ${span(q.label)} and box ${span(q.box)} in the pane ${span(q.pane)}`).toBe(true);
      note(11, `security added by AI, 300-character quote, at ${name}: room left under the box (px)`, Math.round(q.pane.bottom - q.box.bottom));
      // 12: the reason, the badge, Assign and the flag are in view as well
      const reason = page.getByRole('heading', { name: 'Why Security was asked' });
      expect(inside(await rectOf(reason), q.pane)).toBe(true);
      expect(inside(await rectOf(page.getByText('Added automatically by AI')), q.pane)).toBe(true);
      expect(inside(await rectOf(page.getByRole('button', { name: /^Assign to me, / })), q.pane)).toBe(true);
      expect(inside(await rectOf(page.getByRole('button', { name: /Flag as misrouted/ })), q.pane)).toBe(true);
      // 6: the sign-off button is in view
      const btn = await rectOf(signOffButton(page, 'security'));
      expect(btn.top).toBeGreaterThanOrEqual(0);
      expect(btn.bottom).toBeLessThanOrEqual(size[1]);
    }
    // 17: the first quote takes at most two lines
    await openReview(page, 'security', ids['security/ITR-2026-0009']!, VIEWS.desk);
    const quote = page.locator('[data-pane-body]').nth(1).getByText(LONG_QUOTE_START).first();
    // the quote is cut by style now: the whole 300 characters are in the page, and what shows is the nearest box that clips them
    const lines = await quote.evaluate((el) => {
      let box: HTMLElement = el as HTMLElement;
      for (let e: HTMLElement | null = el as HTMLElement; e && e.tagName !== 'BODY'; e = e.parentElement) {
        if (getComputedStyle(e).overflowY !== 'visible' && e.scrollHeight > e.clientHeight + 1) {
          box = e;
          break;
        }
      }
      const lh = parseFloat(getComputedStyle(box).lineHeight) || parseFloat(getComputedStyle(box).fontSize) * 1.4;
      return { height: box.getBoundingClientRect().height, lh, whole: (box.textContent ?? '').length, clipped: box.scrollHeight > box.clientHeight + 1 };
    });
    note(17, 'the first quote: shown height / line height / characters in the page / clipped by style', [Math.round(lines.height), Math.round(lines.lh), lines.whole, lines.clipped]);
    expect(lines.height / lines.lh, 'at most two lines').toBeLessThanOrEqual(2.05);
    expect(lines.clipped, 'the quote shown is cut by style').toBe(true);
    // one press shows the rest
    await page.getByText(/Read all of it/).click();
    const full = await page.locator('[data-pane-body]').nth(1).innerText();
    expect(full.replace(/\s+/g, ' ')).toContain('which slows the unit down each single hour of every day.');
    await note17Shown(page);
  });

  async function note17Shown(page: Page): Promise<void> {
    const text = (await page.locator('[data-pane-body]').nth(1).innerText()).replace(/\s+/g, ' ');
    note(17, 'after one press the whole 300 characters are on the page', text.includes('Visitors to the new east wing') && text.includes('every day.'));
  }
});

// ---------------------------------------------------------------------------------------------------------------------------------------
test.describe('the window decides one column or two', () => {
  test('check 16: one column at 1024 x 659 with no inner scroll, two panes at 1024 x 660; the request form is two panes at 1024 x 600', async ({ page }) => {
    const layout = () =>
      page.evaluate(() => {
        const [a, b] = [...document.querySelectorAll('[data-pane-body]')] as HTMLElement[];
        const ra = a!.getBoundingClientRect();
        const rb = b!.getBoundingClientRect();
        return { sideBySide: ra.right <= rb.left + 1, innerScroll: [a, b].map((e) => getComputedStyle(e!).overflowY), docScroll: document.documentElement.scrollHeight - innerHeight };
      });
    await open(page, 'security', VIEWS.oneUnder);
    const one = await layout();
    expect(one.sideBySide, 'one column at 1024 x 659').toBe(false);
    expect(one.innerScroll, 'no inner scroll at 1024 x 659').toEqual(['visible', 'visible']);
    expect(one.docScroll, 'the window scrolls instead').toBeGreaterThan(0);
    await open(page, 'security', VIEWS.edge);
    const two = await layout();
    expect(two.sideBySide, 'two panes at 1024 x 660').toBe(true);
    expect(two.innerScroll).toEqual(['auto', 'auto']);
    expect(two.docScroll, 'the window itself does not scroll').toBeLessThanOrEqual(1);
    note(16, '1024 x 659 / 1024 x 660: side by side, inner scroll, window overflow (px)', [one, two]);

    // the request form (a draft of Sam's): two panes from 600 high, as before
    await page.setViewportSize({ width: 1024, height: 600 });
    await signInAs(page, 'sam-ortiz');
    const mine = (await (await fetch('http://127.0.0.1:3103/api/submissions', { headers: { 'X-Local-Persona': 'sam-ortiz' } })).json()) as { items: { id: string; stage: { id: string } }[] };
    const draft = mine.items.find((i) => i.stage.id === 'draft');
    expect(draft, 'Sam has a draft in the sample').toBeDefined();
    await page.goto(`/submissions/${draft!.id}/describe`);
    await page.getByRole('heading', { level: 1 }).waitFor();
    await page.waitForLoadState('networkidle');
    const grid = (h: number) => page.setViewportSize({ width: 1024, height: h }).then(() => page.evaluate(() => [...document.querySelectorAll('[data-pane-body]')].length));
    const panes600 = await grid(600);
    note(16, 'request form at 1024 x 600: pane bodies on the page', panes600);
    expect(panes600, 'the request form still has its two panes at 1024 x 600').toBe(2);
    const side = await page.evaluate(() => {
      const [a, b] = [...document.querySelectorAll('[data-pane-body]')] as HTMLElement[];
      return a!.getBoundingClientRect().right <= b!.getBoundingClientRect().left + 1;
    });
    expect(side, 'side by side at 1024 x 600').toBe(true);
  });
});

// ---------------------------------------------------------------------------------------------------------------------------------------
test('check 6: the sign-off button is in view at 1440 x 900 and 1366 x 768 without scrolling', async ({ page }) => {
  for (const size of [VIEWS.desk, VIEWS.laptop]) {
    await open(page, 'security', size);
    const r = await rectOf(signOffButton(page, 'security'));
    const scrolled = await page.evaluate(() => ({ y: window.scrollY, over: document.documentElement.scrollHeight - innerHeight }));
    expect(r.top).toBeGreaterThanOrEqual(0);
    expect(r.bottom, `the button ends at ${r.bottom}, the window is ${size[1]} high`).toBeLessThanOrEqual(size[1]);
    expect(scrolled.y + scrolled.over, 'the window does not scroll').toBeLessThanOrEqual(1);
    note(6, `security at ${size[0]} x ${size[1]}: room under the sign-off button (px)`, Math.round(size[1] - r.bottom));
  }
});

// ---------------------------------------------------------------------------------------------------------------------------------------
test.describe('drafts at opening (check 11)', () => {
  test('a finished draft that has only a brief (Legal)', async ({ page }) => {
    await scriptAi('brief');
    await open(page, 'legal', VIEWS.laptop);
    await draftAndWait(page);
    await expect(page.getByText('No answer could be drafted. The brief is below.')).toBeVisible();
    for (const size of [VIEWS.laptop, VIEWS.desk]) {
      await open(page, 'legal', size);
      await page.locator('[data-ai-state]').first().waitFor();
      const q = await firstQuestion(page);
      expect(inside(q.label, q.pane) && inside(q.box, q.pane), `at ${size.join(' x ')}`).toBe(true);
      note(11, `legal, a draft with only a brief, at ${size.join(' x ')}: room under the box (px)`, Math.round(q.pane.bottom - q.box.bottom));
      expect(q.caption && inside(q.caption, q.pane), 'the caption is in view too').toBe(true);
    }
  });

  test('a drafted answer waiting (Data)', async ({ page }) => {
    await scriptAi('answer');
    await open(page, 'data', VIEWS.laptop);
    await draftAndWait(page);
    for (const size of [VIEWS.laptop, VIEWS.desk]) {
      await open(page, 'data', size);
      await page.locator('[data-ai-state]').first().waitFor();
      const q = await firstQuestion(page);
      expect(inside(q.label, q.pane) && inside(q.box, q.pane), `at ${size.join(' x ')}`).toBe(true);
      note(11, `data, a drafted answer waiting, at ${size.join(' x ')}: room under the box (px)`, Math.round(q.pane.bottom - q.box.bottom));
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------------------------------
test.describe('claims (Compliance, brief and drafted answer)', () => {
  test('check 1: every claim type opens the exact words, marked and in view, in one press', async ({ page }) => {
    await scriptAi('both');
    await open(page, 'compliance', VIEWS.desk);
    await draftAndWait(page);
    await ensureBrief(page);
    const cases: [string, () => Locator, string][] = [
      ['a drafted answer', () => answerCard(page), QUOTE],
      ['a brief point', () => briefCard(page), QUOTE],
    ];
    for (const [what, card, words] of cases) {
      await page.keyboard.press('Escape');
      const button = card().getByRole('button', { name: SHOW });
      let presses = 0;
      await button.click();
      presses += 1;
      const marks = requestPane(page).locator('mark');
      await expect(marks, `${what}: the words are marked in the request`).toHaveCount(1);
      expect((await marks.innerText()).replace(/\s+/g, ' '), `${what}: exactly the quoted words are marked`).toBe(words);
      const pane = await rectOf(requestPane(page));
      const m = await rectOf(marks);
      expect(inside(m, pane), `${what}: the marked words are in view (mark ${m.top}..${m.bottom}, pane ${pane.top}..${pane.bottom})`).toBe(true);
      await expect(page.getByRole('status').filter({ hasText: 'Marked in the request' }), `${what}: said politely`).toBeVisible();
      await expect(button).toContainText('Shown in the request');
      note(1, `${what}: presses / mark inside the request pane by (px above, px below)`, [presses, Math.round(m.top - pane.top), Math.round(pane.bottom - m.bottom)]);
    }
    // the AI's added domain: its own quote
    await openReview(page, 'security', ids['security/ITR-2026-0009']!, VIEWS.desk);
    const aiAdded = page.locator('[data-pane-body]').nth(1).getByRole('button', { name: SHOW }).first();
    await aiAdded.click();
    const mark = requestPane(page).locator('mark');
    await expect(mark).toHaveCount(1);
    const whole = (await mark.innerText()).replace(/\s+/g, ' ');
    expect(whole.length, 'all 300 characters of the quote are marked').toBe(300);
    const pane = await rectOf(requestPane(page));
    const m = await rectOf(mark);
    expect(inside(m, pane), 'the 300 characters are in view').toBe(true);
    note(1, 'AI-added reason: characters marked / mark height (px) / pane height (px)', [whole.length, Math.round(m.height), Math.round(pane.height)]);
    // The comparison with a past request is a fourth claim type that no sample can reach: no past request is listed as similar for any reader, so none can be drawn.
  });

  test('check 13: pressing "Show in the request" moves Add to my sign-off note and Dismiss by 0 px', async ({ page }) => {
    await open(page, 'compliance', VIEWS.desk);
    await ensureBrief(page);
    const buttons = () => Promise.all([rectOf(briefCard(page).getByRole('button', { name: /Add to my sign-off note/ })), rectOf(briefCard(page).getByRole('button', { name: 'Dismiss' })), rectOf(briefCard(page).getByRole('button', { name: SHOW }))]);
    // Playwright scrolls a button into view before pressing it; do that first, so only the app's own movement is measured
    await briefCard(page).evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const before = await buttons();
    await briefCard(page).getByRole('button', { name: SHOW }).click();
    await expect(requestPane(page).locator('mark')).toHaveCount(1);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const after = await buttons();
    const delta = before.map((b, i) => Math.max(Math.abs(b.top - after[i]!.top), Math.abs(b.left - after[i]!.left), Math.abs(b.width - after[i]!.width), Math.abs(b.height - after[i]!.height)));
    note(13, 'largest move of Add to my sign-off note / Dismiss / the Show button itself (px)', delta);
    for (const d of delta) expect(d).toBeLessThanOrEqual(0.5);
  });

  test('check 14: with a claim shown, the only yellow fill in the window is the requester\'s words', async ({ page }) => {
    // an "Out of date" badge is made visible by changing what the page is told about one other domain (the page only draws it)
    await page.route((url) => /^\/api\/submissions\/[^/]+\/domains\/compliance$/.test(url.pathname), async (route) => {
      const res = await route.fetch({ url: `${REVIEW_API}${new URL(route.request().url()).pathname}` });
      const body = (await res.json()) as { peers: { status: string }[]; actions: { signOff: { unmetRequirementIds?: string[] } } };
      if (body.peers[0]) body.peers[0].status = 'stale';
      // without this field the page keeps the heading's own "Not started" badge in view (it is the same state the sign-off line would say)
      delete body.actions.signOff.unmetRequirementIds;
      await route.fulfill({ response: res, json: body });
    });
    await open(page, 'compliance', VIEWS.desk);
    await ensureBrief(page);
    await page.getByText('Names and states').click();
    await expect(page.getByText('Needs another look').first()).toBeVisible();
    await expect(page.getByText('Not started', { exact: true }).first(), 'a "Not started" badge is on the page').toBeVisible();
    note(14, 'badges on the page', ['Not started', 'Needs another look']);
    await briefCard(page).getByRole('button', { name: SHOW }).click();
    await expect(requestPane(page).locator('mark')).toHaveCount(1);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const fills = await yellowFills(page);
    const other = fills.filter((f) => !f.where.startsWith('mark'));
    note(14, 'yellow fills: the mark / anything else', [fills.length - other.length, other]);
    expect(fills.length - other.length, 'the requester\'s words are yellow').toBeGreaterThan(0);
    expect(other, 'no other yellow fill in the window').toEqual([]);
  });

  test('check 15: after adding a point, "can read your comment" is in view beside the button and in the record line', async ({ page }) => {
    // Data: its required question is answered, so the sign-off area shows its record line (in Compliance sign-off is blocked and the line says why instead)
    await scriptAi('both');
    await open(page, 'data', VIEWS.desk);
    await page.locator('[data-ai-state]').first().waitFor({ timeout: 4000 }).catch(() => undefined);
    if ((await briefCard(page).count()) === 0) await draftAndWait(page);
    await briefCard(page).waitFor();
    // set-up: the required question is answered, so sign-off is possible and the record line is shown
    await workPane(page).locator('[data-question-id] textarea').first().fill('Small. A few hundred rows a week.');
    await workPane(page).locator('[data-question-id] textarea').first().press('Tab');
    await expect(signOffButton(page, 'data')).not.toHaveAttribute('aria-disabled', 'true', { timeout: 15_000 });
    await briefCard(page).getByRole('button', { name: /Add to my sign-off note/ }).click();
    const beside = briefCard(page).getByText(/can read your comment once you sign off/);
    await expect(beside).toBeVisible();
    const pane = await rectOf(workPane(page));
    const button = await rectOf(briefCard(page).getByRole('button', { name: /Add to my sign-off note/ }));
    const words = await rectOf(beside);
    expect(inside(words, pane), 'the sentence is inside the work pane').toBe(true);
    expect(Math.abs((words.top + words.bottom) / 2 - (button.top + button.bottom) / 2), 'the sentence is on the button\'s line').toBeLessThan(40);
    const record = footer(page).getByText(/the person who made the request can read it/);
    await expect(record).toBeVisible();
    const foot = await rectOf(footer(page));
    expect(inside(await rectOf(record), foot), 'the record line is in view in the sign-off area').toBe(true);
    note(15, 'sentence beside the button (px from the button\'s line) / record line in view', [Math.round(Math.abs((words.top + words.bottom) / 2 - (button.top + button.bottom) / 2)), true]);
  });

  test('check 2: when the answer changed after the draft, the claim says so, nothing is marked, and Add cannot be used (check 15, second part)', async ({ page }) => {
    await page.route((url) => /^\/api\/submissions\/[^/]+$/.test(url.pathname), async (route) => {
      const res = await route.fetch({ url: `${REVIEW_API}${new URL(route.request().url()).pathname}` });
      await route.fulfill({ response: res, body: (await res.text()).split(QUOTE).join('Nurses walk far') });
    });
    await open(page, 'compliance', VIEWS.desk);
    await ensureBrief(page);
    await expect(briefCard(page).getByText('These words are no longer in the request, so this point cannot be added.')).toBeVisible();
    await expect(answerCard(page).getByText('These words are no longer in the request.')).toBeVisible();
    await expect(page.locator('mark'), 'nothing is marked anywhere').toHaveCount(0);
    expect(await briefCard(page).getByRole('button', { name: SHOW }).count(), 'there is no "Show in the request" on a claim whose words are gone').toBe(0);
    const add = briefCard(page).getByRole('button', { name: /Add to my sign-off note/ });
    await expect(add).toHaveAttribute('aria-disabled', 'true');
    const describedBy = await add.getAttribute('aria-describedby');
    const said = await page.evaluate((ids) => (ids ?? '').split(' ').map((i) => document.getElementById(i)?.textContent ?? '').join(' '), describedBy);
    expect(said, 'the button points at the reason').toContain('no longer in the request, so this point cannot be added');
    await add.click({ force: true });
    await expect(page.getByText(/Added\. The person who made the request/)).toHaveCount(0);
    note(2, 'marks on the page / Add disabled / its description', [0, true, said.trim().slice(0, 80)]);
  });

  test('check 8: no AI claim has more than two borders around it, its own included', async ({ page }) => {
    await open(page, 'compliance', VIEWS.desk);
    await ensureBrief(page);
    const counts: number[] = [];
    for (const card of [briefCard(page), answerCard(page)]) {
      const n = await borderCount(card);
      counts.push(n);
      expect(n).toBeLessThanOrEqual(2);
    }
    await openReview(page, 'security', ids['security/ITR-2026-0009']!, VIEWS.desk);
    await page.getByText(/Read all of it/).click();
    const written = page.getByText('Written by AI, not checked').first();
    const n = await borderCount(written);
    counts.push(n);
    expect(n, 'the AI-added reason').toBeLessThanOrEqual(2);
    note(8, 'borders around: brief point / drafted answer / AI-added reason', counts);
  });

  test('check 9: with reduced motion nothing animates (and with motion allowed the same press does, so the test can see it)', async ({ page }) => {
    const motion = () =>
      page.evaluate(async () => {
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const running = document.getAnimations().filter((a) => a.playState === 'running' && (a.effect?.getComputedTiming().activeDuration as number) > 1).length;
        const slow = [...document.querySelectorAll('*')].filter((e) => {
          const s = getComputedStyle(e);
          const secs = (v: string) => Math.max(0, ...v.split(',').map((x) => parseFloat(x) * (x.trim().endsWith('ms') ? 0.001 : 1)));
          return secs(s.transitionDuration) > 0.001 || secs(s.animationDuration) > 0.001;
        }).length;
        return { running, slow };
      });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page, 'compliance', VIEWS.desk);
    await ensureBrief(page);
    await briefCard(page).getByRole('button', { name: SHOW }).click();
    const reduced = await motion();
    note(9, 'reduced motion: running animations / elements with a transition or animation over 1 ms', reduced);
    expect(reduced.running).toBe(0);
    expect(reduced.slow).toBe(0);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await open(page, 'compliance', VIEWS.desk);
    await ensureBrief(page);
    const quick = page.evaluate(() => {
      let seen = 0;
      const t = setInterval(() => (seen = Math.max(seen, document.getAnimations().length)), 10);
      return new Promise<number>((r) => setTimeout(() => (clearInterval(t), r(seen)), 600));
    });
    await briefCard(page).getByRole('button', { name: SHOW }).click();
    const allowed = await quick;
    note(9, 'motion allowed: most animations seen at once after the same press', allowed);
    expect(allowed, 'the test can see motion when it is allowed').toBeGreaterThan(0);
    await page.emulateMedia({ reducedMotion: 'reduce' });
  });
});

// ---------------------------------------------------------------------------------------------------------------------------------------
test.describe('nothing jumps when a draft arrives or fails', () => {
  test('check 7: while someone types in the second question and a draft arrives for the first, the box in use moves by at most one line (20 px)', async ({ page }) => {
    await scriptAi('answer');
    // two fresh domains of the same request, one per window, because a draft that is already there would not arrive again
    const runs: [readonly [number, number], Domain, string][] = [[VIEWS.laptop, 'architecture', robot('architecture')], [VIEWS.desk, 'projectManagement', robot('projectManagement')]];
    for (const [size, domain, id] of runs) {
      await openReview(page, domain, id, size);
      const second = workPane(page).locator('[data-question-id] textarea').nth(1);
      await second.scrollIntoViewIfNeeded();
      await draftButton(page).click();
      await second.click();
      const start = await rectOf(second);
      let worst = 0;
      const track = setInterval(() => void rectOf(second).then((r) => (worst = Math.max(worst, Math.abs(r.top - start.top)))).catch(() => undefined), 25);
      await second.pressSequentially('Typing while the draft is made, a few words at a time.', { delay: 120 });
      await page.locator('[data-ai-state]').first().waitFor();
      clearInterval(track);
      const end = await rectOf(second);
      worst = Math.max(worst, Math.abs(end.top - start.top));
      note(7, `${domain}: the box in use moved by at most (px) at ${size.join(' x ')}`, Math.round(worst));
      expect(worst).toBeLessThanOrEqual(20);
    }
  });

  test('check 20: when a draft fails, the message is in the button\'s row and the box moves by at most two lines (40 px)', async ({ page }) => {
    await scriptAi('fail');
    await openReview(page, 'applications', robot('applications'), VIEWS.desk);
    const box = page.locator('[data-pane-body]').nth(1).locator('[data-question-id] textarea, [data-question-id] input').first();
    const before = await rectOf(box);
    const button = await rectOf(draftButton(page));
    await draftButton(page).click();
    const message = page.getByText('Nothing was drafted.');
    await expect(message).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(300);
    const m = await rectOf(message);
    const after = await rectOf(box);
    const overlap = Math.min(m.bottom, button.bottom) - Math.max(m.top, button.top);
    const moved = Math.abs(after.top - before.top);
    note(20, 'box moved (px) / message overlaps the button\'s row by (px) / button rows, message rows', [Math.round(moved), Math.round(overlap), span(button), span(m)]);
    expect.soft(overlap, `the message shares the button's row (button ${span(button)}, message ${span(m)})`).toBeGreaterThan(0);
    expect.soft(moved, 'the box moved by more than two lines').toBeLessThanOrEqual(40);
    await scriptAi('both');
  });
});

// ---------------------------------------------------------------------------------------------------------------------------------------
test.describe('check 5: no axe failure, contrast included; no sideways scroll at 390 or 320', () => {
  const states: [string, Domain, string, boolean][] = [
    ['opening, Security', 'security', ROBOT, false],
    ['drafted brief and answer, Compliance', 'compliance', ROBOT, false],
    ['Security added by AI', 'security', 'ITR-2026-0009', true],
  ];
  for (const [name, domain, ref, aiFold] of states) {
    test(name, async ({ page }) => {
      const id = ref === ROBOT ? robot(domain) : ids[`${domain}/${ref}`]!;
      for (const size of [VIEWS.narrow, VIEWS.phone, VIEWS.tablet, VIEWS.desk]) {
        await openReview(page, domain, id, size);
        if (aiFold) await page.getByText(/Read all of it/).click();
        else await page.getByText(/Read the reasons/).first().click().catch(() => undefined);
        if (domain === 'compliance') await ensureBrief(page);
        await page.waitForTimeout(300);
        const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(sideways, `sideways scroll at ${size[0]} px`).toBeLessThanOrEqual(0);
        if (size[0] === 320) {
          note(5, `${name} at 320 px: sideways scroll (px)`, Math.max(0, sideways));
          continue;
        }
        const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
        const bad = result.violations.map((v) => `${v.id} (${v.nodes.length}): ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
        note(5, `${name} at ${size[0]} px: axe failures / contrast nodes the tool could not decide / sideways px`, [bad, result.incomplete.filter((v) => v.id === 'color-contrast').reduce((n, v) => n + v.nodes.length, 0), Math.max(0, sideways)]);
        expect(bad, `axe at ${size[0]} px`).toEqual([]);
      }
    });
  }
});

// ---------------------------------------------------------------------------------------------------------------------------------------
test('check 10: the words of a past request the reader may not open are not in any response or on the page', async ({ page }) => {
  // The made-up past requests of the sample; none is listed for any reader of these requests, so none may open.
  const past = ['Badge printers for the urgent care front desk', 'Automated dispensing cabinets on two inpatient units', 'Interface sending lab orders from the clinic system to a reference lab', 'Shift coverage report built with an AI assistant', 'Scheduling add-on for the student portal', 'Extra licences for the survey tool', 'Lighting sensors for a parking garage'];
  // None is listed for any reader of these requests: the server's own answer for the pages below says so.
  const listed = await Promise.all(['security', 'compliance'].map(async (d) => (await (await fetch(`http://127.0.0.1:3103/api/submissions/${robot(d as Domain)}/similar/domains/${d}`, { headers: { 'X-Local-Persona': REVIEWERS[d as Domain] } })).json()) as { items: unknown[] }));
  expect(listed.map((l) => l.items.length), 'no past request is listed for these readers').toEqual([0, 0]);
  const bodies: string[] = [];
  page.on('response', (r) => {
    if (r.url().includes('/api/')) void r.text().then((t) => bodies.push(t)).catch(() => undefined);
  });
  await scriptAi('both');
  for (const d of ['security', 'compliance'] as const) {
    await open(page, d, VIEWS.desk);
    await page.getByText(/Read the reasons/).first().click();
    if (d === 'compliance') await ensureBrief(page);
    await page.waitForTimeout(500);
    const onPage = await page.locator('body').innerText();
    for (const t of past) expect(onPage, `${d}: the page names no past request ("${t}")`).not.toContain(t);
  }
  await page.waitForTimeout(500);
  const all = bodies.join('\n');
  for (const t of past) expect(all, `no response holds "${t}"`).not.toContain(t);
  // the search reads what it should: this request's own title is in what was captured
  expect(all, 'the captured responses hold this request\'s own title').toContain('Medication robot for inpatient rooms');
  note(10, 'responses searched (count) / bytes', [bodies.length, all.length]);
});

// ---------------------------------------------------------------------------------------------------------------------------------------
test.describe('actions from the queue to signed off (these change the sample data, so they come last)', () => {
  async function walk(page: Page, domain: Domain, alreadyAnswered: boolean): Promise<number> {
    await page.setViewportSize({ width: VIEWS.laptop[0], height: VIEWS.laptop[1] });
    await signInAs(page, REVIEWERS[domain] as never);
    await page.goto('/domains');
    await page.getByRole('link', { name: new RegExp(ROBOT) }).first().waitFor();
    let actions = 0;
    await page.getByRole('link', { name: new RegExp(ROBOT) }).first().click(); // 1: open the request
    actions += 1;
    await page.getByRole('heading', { level: 1 }).waitFor();
    if (!alreadyAnswered) {
      const box = workPane(page).locator('[data-question-id] textarea').first();
      await box.fill('Moderate. It handles medicine counts on the hospital network.'); // 2: the one required answer
      await box.press('Tab'); // leaving the box is how it is saved
      actions += 1;
    }
    const sign = signOffButton(page, domain);
    await expect(sign).not.toHaveAttribute('aria-disabled', 'true', { timeout: 15_000 });
    await sign.click(); // the last: sign off
    actions += 1;
    await expect(page.getByText(/Signed off by/).first()).toBeVisible();
    return actions;
  }

  test('check 3: three actions, or two when already answered; opening the reason is never one of them', async ({ page }) => {
    const answered = await walk(page, 'security', false);
    note(3, 'actions: open, answer, sign off (Security, nothing answered)', answered);
    expect(answered).toBe(3);
    // Data: the reviewer's answer is already saved (done as set-up, not counted)
    await open(page, 'data', VIEWS.laptop);
    await workPane(page).locator('[data-question-id] textarea').first().fill('Small. A few hundred rows a week.');
    await workPane(page).locator('[data-question-id] textarea').first().press('Tab');
    await expect(signOffButton(page, 'data')).not.toHaveAttribute('aria-disabled', 'true', { timeout: 15_000 });
    const already = await walk(page, 'data', true);
    note(3, 'actions: open, sign off (Data, already answered)', already);
    expect(already).toBe(2);
  });

  test('check 4: with AI off the same path works', async ({ page }) => {
    await setAiSwitch('unavailable');
    try {
      const actions = await walk(page, 'legal', false);
      note(4, 'actions with the AI switched off (Legal)', actions);
      expect(actions).toBe(3);
    } finally {
      await setAiSwitch('normal');
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------------------------------
// 21: the coordinator page. It is measured on the T1 server and its samples (the ones baseline.json was written from), not on the scripted one,
// so the same page can be compared with the same numbers. Same lines and buttons: the count of visible links and buttons is equal; and nothing
// that matters to a reader got worse.
// The baseline holds 6 links, not 7: "Sign-offs and governance" moved into the Details dialog (plan S14, row 3); coordinator.layout.spec 2k checks it there.
// The baseline holds 4 buttons, not 3: "Show full questions" belongs to the request pane (plan S14-coordinator-page.md line 5, AppRequestPane) and is the approved design.
// A count alone hides a swap, so the NAMES of the visible buttons are checked too, at every width.
// Wave 7 (S37, D-105) adds one more: the control that opens the command bar, first in the header for staff and reviewers.
const FIND = /^Find a request or page/;
const WORKSPACE_BUTTONS = ['Switch person', 'Details', 'Show full questions', 'Send to governance'];
test.describe('check 21: the coordinator page is as the baseline', () => {
  const stored = JSON.parse(readFileSync(fileURLToPath(new URL('./baseline.json', import.meta.url)), 'utf8')) as { results: Record<string, { contrast: number; otherAxe: number; sidewaysPx: number; links: number; buttons: number }> };
  for (const w of WIDTHS) {
    test(`workspace at ${w.name}`, async ({ browser }) => {
      const context = await browser.newContext({ viewport: { width: w.width, height: w.height }, reducedMotion: 'reduce' });
      try {
        const page = await context.newPage();
        const samples = await findSamples();
        await signInAs(page, 'bea-lin');
        await page.goto(`/submissions/${samples.domainReviewId}/workspace`);
        await settle(page);
        const m = await measure(page);
        const was = stored.results[`2 Coordinator workspace / workspace @ ${w.name}`]!;
        note(21, `workspace at ${w.name}: links / buttons now, links / buttons in the baseline`, [m.links, m.buttons, was.links, was.buttons]);
        expect(m.links, 'the same links').toBe(was.links);
        expect(m.buttons, 'the same buttons, and the command bar control').toBe(was.buttons + 1);
        const names = await page.evaluate(() =>
          [...document.querySelectorAll('button, [role="button"]')]
            .filter((el) => {
              const r = el.getBoundingClientRect();
              const st = getComputedStyle(el);
              return r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && st.display !== 'none';
            })
            .map((el) => (el.textContent ?? '').replace(/\s+/g, ' ').trim()),
        );
        note(21, `workspace at ${w.name}: the names of the visible buttons`, names);
        expect(names.filter((n) => !FIND.test(n)), 'the same buttons by name, in this order').toEqual(WORKSPACE_BUTTONS);
        expect(names.filter((n) => FIND.test(n)), 'the command bar control, once').toHaveLength(1);
        expect(m.contrast).toBeLessThanOrEqual(was.contrast);
        expect(m.otherAxe).toBeLessThanOrEqual(was.otherAxe);
        expect(m.sidewaysPx).toBeLessThanOrEqual(was.sidewaysPx);
      } finally {
        await context.close();
      }
    });
  }
});

// Review round 3, M1: after a refusal ("changed since you opened it") the retry WORKS; and a copy cached from an earlier visit is never the version a write is sent at.
test.describe('a refusal is followed by a retry that works', () => {
  const colleagueTakes = async (id: string): Promise<void> => {
    const as = { 'X-Local-Persona': 'reviewer-two-domains', 'content-type': 'application/json' };
    const me = (await (await fetch(`${REVIEW_API}/api/me`, { headers: as })).json()) as { oid: string };
    const now = (await (await fetch(`${REVIEW_API}/api/submissions/${id}/domains/compliance`, { headers: as })).json()) as { version: number };
    const res = await fetch(`${REVIEW_API}/api/submissions/${id}/domains/compliance/assignee`, { method: 'PUT', headers: as, body: JSON.stringify({ oid: me.oid, expectedVersion: now.version }) });
    expect(res.ok, `the colleague took the review: ${res.status} ${await res.clone().text()}`).toBe(true);
  };
  const take = (page: Page): Locator => page.getByRole('button', { name: /^(Assign to me|Take over from)/ });

  test('M1a: a colleague took it after the page opened: one refusal, then the same button goes through', async ({ page }) => {
    const id = await requestId('compliance', ROBOT);
    await openReview(page, 'compliance', id, VIEWS.laptop);
    await colleagueTakes(id);
    await take(page).click();
    await expect(page.getByText(/changed since you opened it/i).first()).toBeVisible();
    await expect(take(page)).toHaveText(/Take over from Mo Tanaka/);
    await take(page).click();
    await expect(page.getByText(/^Taken over from Mo Tanaka/)).toBeVisible();
  });

  test('M1b: the page is opened again with an older copy cached, a colleague changed it meanwhile: the first press goes through', async ({ page }) => {
    const id = await requestId('compliance', ROBOT);
    await openReview(page, 'compliance', id, VIEWS.laptop);
    // leave by the app (the copy stays cached), let the colleague change it, and come back by the app
    await page.evaluate(() => { history.pushState({}, '', '/domains'); dispatchEvent(new PopStateEvent('popstate')); });
    await page.getByRole('heading', { level: 1 }).first().waitFor();
    await expect(take(page)).toHaveCount(0);
    await colleagueTakes(id);
    await page.goBack();
    await take(page).waitFor();
    await take(page).click();
    await expect(page.getByText(/^(Taken over from|Assigned to you)/)).toBeVisible();
    await expect(page.getByText(/changed since you opened it/i)).toHaveCount(0);
  });
});
