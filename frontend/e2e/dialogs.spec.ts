// Real Chrome, the real pages: every dialog a person can open on the main pages, closed in each way it can be closed (Stay / Cancel, Escape,
// and the main action). jsdom cannot show what these checks look for: after a dialog closes the page behind it must be readable again
// (`#root` and its ancestors are not `aria-hidden` or `inert`; Fluent's focus tool tears down with its last user and leaves the page hidden for
// screen readers) and the cursor must be on something sensible, not on the document body. The scripted server of the review page is used
// (nothing real is reached). Each dialog is found by what is on the page, so a dialog that moves into the page (S13, S14) drops out of the
// list by itself and one that is added is checked at once.
import { expect, test, type Page } from '@playwright/test';
import { signInAs } from './support/app.ts';
import { REVIEW_API, startReviewApi, useReviewApi } from './support/domainReview.ts';
import { api } from './support/queues.ts';

let stopApi: () => void = () => undefined;
test.beforeAll(async () => {
  const up = await fetch(`${REVIEW_API}/api/local/personas`).then(
    () => true,
    () => false,
  );
  if (!up) stopApi = await startReviewApi();
});
test.afterAll(() => stopApi());
test.beforeEach(async ({ context }) => {
  await useReviewApi(context);
});
test.describe.configure({ timeout: 60_000 });

const DIALOG = '[role="alertdialog"], [role="dialog"]';

interface After {
  dialogs: number;
  rootHidden: boolean;
  hiddenBodyChildren: string[];
  focus: string;
  focusInPage: boolean;
}
/** What a person (and a screen reader) is left with, read after the page has had time to give the cursor back. */
async function after(page: Page): Promise<After> {
  await page.waitForTimeout(2000);
  return page.evaluate((sel) => {
    const root = document.getElementById('root')!;
    const active = document.activeElement;
    return {
      dialogs: document.querySelectorAll(sel).length,
      rootHidden: root.closest('[aria-hidden="true"], [inert]') !== null || root.getAttribute('aria-hidden') === 'true',
      // Fluent's own one-pixel focus helpers (`<i data-tabster-dummy>`) are hidden on purpose; anything else is not.
      hiddenBodyChildren: [...document.body.children]
        .filter((e) => e.getAttribute('aria-hidden') === 'true' && !e.hasAttribute('data-tabster-dummy'))
        .map((e) => `${e.tagName}#${e.id}`),
      focus:
        active === null ? 'none' : `${active.tagName.toLowerCase()} "${(active.getAttribute('aria-label') ?? active.textContent ?? '').trim().slice(0, 40)}"`,
      focusInPage: active !== null && active !== document.body && root.contains(active),
    };
  }, DIALOG);
}
function expectReadable(label: string, a: After, { dialogOpen = false }: { dialogOpen?: boolean } = {}): void {
  console.log(`${label}: ${JSON.stringify(a)}`);
  if (!dialogOpen) {
    expect(a.dialogs, `${label}: the dialog is gone`).toBe(0);
    expect(a.rootHidden, `${label}: the page behind is not hidden from screen readers`).toBe(false);
    expect(a.hiddenBodyChildren, `${label}: nothing else on the page is hidden`).toEqual([]);
    expect(a.focusInPage, `${label}: the cursor is on something in the page (${a.focus})`).toBe(true);
  }
}

/** Presses of a dialog that do not do the thing: its first button that says Cancel or Stay, and Escape. */
const quietButton = (page: Page) =>
  page
    .locator(DIALOG)
    .getByRole('button', { name: /^(Cancel|Stay)$/ })
    .first();

interface Case {
  name: string;
  /** Signs in, opens the page, and presses what opens the dialog. */
  open: (page: Page) => Promise<void>;
  /** The main action of the dialog (what it is for); not run when it would change what the other cases need. */
  main?: (page: Page) => Promise<void>;
}

/** Holds back every save, so what is typed stays "unsaved" long enough to be asked about. */
const holdSaves = (page: Page) =>
  page.route(
    (u) => u.pathname.startsWith('/api/'),
    (r) => (r.request().method() === 'GET' ? r.fallback() : undefined),
  );

/** A new draft of Jamie Doe, started the way a person starts one (the button on Home). Answers its id. */
async function startDraft(page: Page): Promise<string> {
  await signInAs(page, 'jamie-doe');
  await page.goto('/home');
  await page.getByRole('button', { name: /Start an IT request/ }).click();
  await page.waitForURL(/\/submissions\/[^/]+\/edit/);
  return new URL(page.url()).pathname.split('/')[2]!;
}

const cases: Case[] = [
  {
    name: 'leave the one-question form with an answer that is not saved',
    open: async (page) => {
      const id = await startDraft(page);
      await page.goto(`/submissions/${id}/edit?step=1`);
      await page.getByRole('heading', { level: 1 }).waitFor();
      await page.waitForLoadState('networkidle');
      await holdSaves(page);
      await page.locator('main input[type="text"], main input:not([type])').first().fill('A new idea');
      await page.getByRole('link', { name: 'Home', exact: true }).click();
      await page.getByRole('alertdialog').waitFor();
    },
    main: async (page) => {
      await page.getByRole('button', { name: 'Leave', exact: true }).click();
      await page.waitForURL((u) => u.pathname === '/');
    },
  },
  {
    name: 'leave the one-screen AI page with words that are not saved',
    open: async (page) => {
      const id = await startDraft(page);
      await page.goto(`/submissions/${id}/describe`);
      await page.getByRole('heading', { level: 1 }).waitFor();
      await page.waitForLoadState('networkidle');
      await holdSaves(page);
      await page.getByRole('textbox', { name: /in your own words/ }).fill('Some words');
      await page.getByRole('link', { name: 'Home', exact: true }).click();
      await page.getByRole('alertdialog').waitFor();
    },
    main: async (page) => {
      await page.getByRole('button', { name: 'Leave', exact: true }).click();
      await page.waitForURL((u) => u.pathname === '/');
    },
  },
];

async function reviewOf(domain: string, reference: string): Promise<string> {
  const q = await api<{ items: { id: string; reference: string }[] }>(`/api/queues/itRequest/domains/${domain}`, 'ada-park');
  const hit = q.items.find((i) => i.reference === reference);
  if (!hit) throw new Error(`${reference} is not in the ${domain} queue`);
  return hit.id;
}
cases.push({
  name: 'flag a request as misrouted (domain review)',
  open: async (page) => {
    const id = await reviewOf('security', 'ITR-2026-0001');
    await signInAs(page, 'reviewer-security');
    await page.goto(`/submissions/${id}/domains/security`);
    await page.getByRole('button', { name: /^Sign off for / }).waitFor();
    await page.waitForLoadState('networkidle');
    await page.getByRole('button', { name: /Flag as misrouted/ }).click();
    await page.getByRole('alertdialog').waitFor();
  },
  main: async (page) => {
    const dialog = page.getByRole('alertdialog');
    await dialog.getByRole('textbox').fill('This belongs to another domain.');
    await dialog.getByRole('button', { name: /^Send flag on/ }).click();
    await page.getByRole('alertdialog').waitFor({ state: 'detached' });
  },
});

cases.push({
  name: 'leave the review page with a comment that is not saved (the page guard)',
  open: async (page) => {
    const id = await reviewOf('security', 'ITR-2026-0001');
    await signInAs(page, 'reviewer-security');
    await page.goto(`/submissions/${id}/domains/security`);
    await page.getByRole('button', { name: /^Sign off for / }).waitFor();
    await page.waitForLoadState('networkidle');
    await page.getByRole('textbox', { name: /^Comment/ }).fill('A comment I have not sent.');
    await page.getByRole('link', { name: 'Domain queue', exact: true }).first().click();
    await page.getByRole('alertdialog').waitFor();
  },
  main: async (page) => {
    await page.getByRole('button', { name: 'Leave', exact: true }).click();
    await page.waitForURL((u) => u.pathname === '/domains');
  },
});

/** Every button that ends in "…" on a staff page, found by what is on the page when the test runs: one request of each stage the coordinator can see. */
async function onePerStage(): Promise<{ stage: string; id: string }[]> {
  const list = await api<{ items: { id: string; stage: { id: string } }[] }>('/api/queues/itRequest/work', 'bea-lin');
  const seen = new Map<string, string>();
  for (const i of list.items) if (!seen.has(i.stage.id)) seen.set(i.stage.id, i.id);
  return [...seen].map(([stage, id]) => ({ stage, id }));
}

async function exercise(page: Page, c: Case, how: 'Stay or Cancel' | 'Escape' | 'main action'): Promise<void> {
  await c.open(page);
  const label = `${c.name} / ${how}`;
  if (how === 'Stay or Cancel') {
    await quietButton(page).click();
    expectReadable(label, await after(page));
  } else if (how === 'Escape') {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(600);
    // A dialog that asks a question (Stay or Leave) may refuse Escape; then it is still open and the page behind is hidden on purpose.
    const still = await page.locator(DIALOG).count();
    if (still > 0) {
      console.log(`${label}: Escape leaves the dialog open (that is allowed for a question that must be answered)`);
      await quietButton(page).click();
    }
    expectReadable(label, await after(page));
  } else {
    await c.main!(page);
    expectReadable(label, await after(page));
  }
}

for (const c of cases) {
  for (const how of ['Stay or Cancel', 'Escape', 'main action'] as const) {
    if (how === 'main action' && !c.main) continue;
    test(`${c.name}: ${how}`, async ({ page }) => {
      await exercise(page, c, how);
    });
  }
}

test('staff pages: every button that opens a dialog, one request of each stage', async ({ page }) => {
  test.setTimeout(240_000);
  await signInAs(page, 'bea-lin');
  const stages = await onePerStage();
  console.log(`stages found: ${JSON.stringify(stages.map((s) => s.stage))}`);
  expect(stages.length).toBeGreaterThan(0);
  for (const { stage, id } of stages) {
    const path = stage === 'governance' ? `/submissions/${id}/governance` : `/submissions/${id}/workspace`;
    const open = async (): Promise<string[]> => {
      await page.goto(path);
      await page.getByRole('heading', { level: 1 }).first().waitFor();
      await page.waitForLoadState('networkidle');
      return page.getByRole('button').evaluateAll((bs) => bs.map((b) => b.textContent?.trim() ?? '').filter((t) => t.endsWith('…')));
    };
    const names = await open();
    console.log(`${stage}: buttons that end in "…": ${JSON.stringify(names)}`);
    for (const n of names) {
      for (const how of ['Stay or Cancel', 'Escape'] as const) {
        await open();
        await page.getByRole('button', { name: n, exact: true }).click();
        await page.waitForTimeout(500);
        if ((await page.locator(DIALOG).count()) === 0) {
          console.log(`${stage}: "${n}" opens in place, not in a dialog`);
          break;
        }
        if (how === 'Stay or Cancel') await quietButton(page).click();
        else {
          await page.keyboard.press('Escape');
          await page.waitForTimeout(600);
          if ((await page.locator(DIALOG).count()) > 0) await quietButton(page).click();
        }
        expectReadable(`${stage} / "${n}" / ${how}`, await after(page));
      }
    }
  }
});
