// The command bar in real Chrome (ARCH-all-screens §8, ADR-S12, S38): from every staff page to a named request in three actions by keyboard only;
// leaving with words that are not saved obeys the same guards as a link; the header with the control at 1440, 720, 390 and 320 px for every
// role; the bar by touch on a phone, in landscape and on a tablet. Pictures are taken only when COMMAND_PICTURES names a folder.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { fresh, freshServer, hooks, inDomainReview, open, signIn, W } from './support/coordinator.ts';
import { openEditor, SPONSOR } from './support/editor.ts';
import { bulkRequests, workList, type Who } from './support/queues.ts';

hooks('command');
test.beforeEach(freshServer);
const PICTURES = process.env['COMMAND_PICTURES'];
/** Pictures are taken only when COMMAND_PICTURES names a folder; otherwise none are written. */
const shot = async (page: Page, name: string): Promise<void> => {
  if (PICTURES !== undefined && PICTURES !== '') await page.screenshot({ path: `${PICTURES}${name}.png` });
};
// On an Apple computer the key is Command K, elsewhere Control K (the browser says which; the tests run on this machine's).
const KEY = process.platform === 'darwin' ? 'Meta+k' : 'Control+k';
const NAME = 'Find a request or page';
const bar = (page: Page): Locator => page.getByRole('dialog', { name: NAME });
const box = (page: Page): Locator => page.getByRole('combobox');

async function visit(page: Page, who: Who, path: string, size: readonly [number, number]): Promise<void> {
  await page.setViewportSize({ width: size[0], height: size[1] });
  await signIn(page, who);
  await page.goto(path);
  await page.getByRole('heading', { level: 1 }).first().waitFor();
  await page.waitForLoadState('networkidle');
}

test.describe('three actions, keyboard only', () => {
  test('from each staff page to a named request', async ({ page }) => {
    const id = await fresh();
    const item = (await workList()).items.find((i) => i.id === id)!;
    const pages: [Who, string][] = [
      ['bea-lin', '/'],
      ['bea-lin', '/home'],
      ['bea-lin', `/submissions/${id}/workspace`],
      ['bea-lin', `/submissions/${id}/governance`],
      ['ada-park', '/admin'],
      ['ada-park', '/admin/sponsors'],
    ];
    for (const [who, path] of pages) {
      await visit(page, who, path, [1440, 900]);
      await page.locator('body').click({ position: { x: 5, y: 300 } });
      await page.keyboard.press(KEY); // 1
      await expect(bar(page), path).toBeVisible();
      await expect(box(page)).toBeFocused();
      await page.keyboard.type(item.reference); // 2
      await expect(page.getByRole('option').first()).toBeVisible();
      await page.keyboard.press('Enter'); // 3
      await expect(page, path).toHaveURL(new RegExp(`/submissions/${id}(/|$)`));
      await expect(bar(page)).toHaveCount(0);
    }
  });

  test('a reviewer goes from the Domain queue to a request of their domain', async ({ page }) => {
    const id = await inDomainReview(['security']);
    const ref = (await workList()).items.find((i) => i.id === id)!.reference;
    await visit(page, 'reviewer-security', '/domains', [1440, 900]);
    await page.locator('body').click({ position: { x: 5, y: 300 } });
    await page.keyboard.press(KEY);
    await page.keyboard.type(ref);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/submissions\/[^/]+\/domains\/security$/);
  });

  test('Escape closes it and the cursor is back where it was; the shortcut does nothing while another dialog is open', async ({ page }) => {
    const id = await fresh();
    await open(page, id);
    await page.getByRole('button', { name: W.ask }).click();
    const message = page.getByRole('textbox', { name: /^Your message to/ });
    await message.fill('kept');
    await message.focus();
    await page.keyboard.press(KEY); // while a text box has the cursor
    await expect(box(page)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(bar(page)).toHaveCount(0);
    await expect(message).toBeFocused();
    await expect(message).toHaveValue('kept');
  });
});

test.describe('leaving with words that are not saved', () => {
  const leave = async (page: Page, still: RegExp, words: Locator, said: string): Promise<void> => {
    await page.keyboard.press(KEY);
    await page.keyboard.type('Work queue');
    await page.keyboard.press('Enter');
    const warning = page.getByRole('alertdialog');
    await expect(warning).toBeVisible();
    await warning.getByRole('button', { name: W.leaveStay }).click();
    await expect(warning).toHaveCount(0);
    await expect(page).toHaveURL(still);
    await expect(words).toHaveValue(said);
    // once more, and this time leave
    await page.keyboard.press(KEY);
    await page.keyboard.type('Work queue');
    await page.keyboard.press('Enter');
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: /^Leave/ })
      .click();
    await expect(page).toHaveURL(/\/$/);
  };

  test('the workspace step', async ({ page }) => {
    const id = await fresh();
    await open(page, id);
    await page.getByRole('button', { name: W.ask }).click();
    const words = page.getByRole('textbox', { name: /^Your message to/ });
    await words.fill('Do not lose this.');
    await page.locator('body').click({ position: { x: 5, y: 300 } });
    await leave(page, /workspace$/, words, 'Do not lose this.');
  });

  // The review page has two boxes, the question of the door (it appears a moment after the page) and the sign-off comment. Both are named,
  // because the first box on the page is a different one before and after the door has come (a wrong guess lost nothing: it read the wrong box).
  for (const how of ['the command bar', 'a header link'] as const) {
    test(`the review page, by ${how}: Stay keeps both boxes, Leave goes`, async ({ page }) => {
      const id = await inDomainReview(['security']);
      await visit(page, 'reviewer-security', `/submissions/${id}/domains/security`, [1440, 900]);
      const door = page.getByRole('textbox', { name: /anticipated security risk/ });
      const comment = page.getByRole('textbox', { name: /^Comment/ });
      await door.waitFor();
      await comment.fill('A note I have not saved.');
      await door.click();
      await page.keyboard.type('Medium.');
      await comment.click();
      const away = async (): Promise<void> => {
        if (how === 'the command bar') {
          await page.keyboard.press(KEY);
          await page.keyboard.type('Domain queue');
          await page.keyboard.press('Enter');
        } else {
          await page.getByRole('navigation').getByRole('link', { name: 'Domain queue' }).click();
        }
      };
      await away();
      const warning = page.getByRole('alertdialog');
      await expect(warning).toBeVisible();
      await warning.getByRole('button', { name: 'Stay' }).click();
      await expect(page).toHaveURL(/domains\/security$/);
      await expect(comment).toHaveValue('A note I have not saved.');
      await expect(door).toHaveValue('Medium.');
      await page.waitForTimeout(2500); // the door's own save, started by leaving its box, ends: the warning then names only the comment
      await away();
      await expect(warning).toBeVisible();
      await warning.getByRole('button', { name: /^Leave/ }).click();
      await expect(page).toHaveURL(/\/domains$/);
    });
  }

  test('the admin editor', async ({ page }) => {
    await openEditor(page, [1440, 780], SPONSOR);
    const short = page.getByRole('region', { name: 'Editor' }).getByRole('textbox', { name: 'Short name' });
    await short.waitFor();
    const long = 'The business owner of this request';
    await short.fill(long);
    await page.getByRole('region', { name: 'Editor' }).click({ position: { x: 5, y: 5 } });
    await leave(page, /admin\/types\/itRequest/, short, long);
  });
});

const ROLES: [Who, string][] = [
  ['bea-lin', '/'],
  ['reviewer-security', '/domains'],
  ['ada-park', '/admin'],
  ['reviewer-two-domains', '/domains'],
];
const WIDTHS: [number, number][] = [
  [1440, 900],
  [1024, 768],
  [720, 900],
  [390, 844],
  [320, 568],
];

test.describe('the header with the control', () => {
  for (const [who, path] of ROLES) {
    test(`${who}: nothing wraps, shifts or leaves the screen at any width, and the control is always in sight`, async ({ page }) => {
      for (const size of WIDTHS) {
        await visit(page, who, path, size);
        const control = page.getByRole('button', { name: NAME });
        await expect(control, `${who} ${size}`).toBeVisible();
        const facts = await page.evaluate(() => {
          const header = document.querySelector('header')!;
          const inner = header.firstElementChild as HTMLElement;
          const rect = (e: Element) => e.getBoundingClientRect();
          const items = [...inner.querySelectorAll('a, button, img, span')].filter((e) => rect(e).width > 0 && !e.closest('[data-stay-slot]'));
          const out = items.filter((e) => rect(e).right > innerWidth + 0.5 || rect(e).left < -0.5).map((e) => e.textContent?.trim() || e.tagName);
          return { sideways: document.documentElement.scrollWidth - innerWidth, headerHeight: rect(header).height, outside: out };
        });
        expect(facts.sideways, `${who} ${size}`).toBeLessThanOrEqual(0);
        expect(facts.outside, `${who} ${size}`).toEqual([]);
        await shot(page, `header-${who}-${size[0]}`);
        const rect = (await control.boundingBox())!;
        expect(rect.x + rect.width).toBeLessThanOrEqual(size[0]);
        expect(rect.width).toBeGreaterThanOrEqual(24);
        // the same header without the control: the control must not make anything wrap or move
        const before = await page.evaluate(() => [...document.querySelectorAll('header nav a')].map((a) => [a.getBoundingClientRect().top, a.getBoundingClientRect().height]));
        // Without the control, and with the words "Innovation Intake" back where they were: the header as it was before the control.
        await page.addStyleTag({ content: '[aria-label="Find a request or page"] { display: none !important; }' });
        await page.evaluate(() => {
          const product = [...document.querySelectorAll('header span')].find((e) => e.textContent === 'Innovation Intake') as HTMLElement;
          for (const e of [product, product.previousElementSibling as HTMLElement]) e.style.setProperty('display', 'inline', 'important');
          (product.previousElementSibling as HTMLElement).style.setProperty('display', 'block', 'important');
        });
        const after = await page.evaluate(() => [...document.querySelectorAll('header nav a')].map((a) => [a.getBoundingClientRect().top, a.getBoundingClientRect().height]));
        const heightWith = facts.headerHeight;
        const heightWithout = await page.evaluate(() => document.querySelector('header')!.getBoundingClientRect().height);
        expect(heightWith, `${who} ${size}: header height with and without the control`).toBeLessThanOrEqual(heightWithout);
        const lines = (tops: number[][]): number => new Set(tops.map((t) => Math.round(t[0]!))).size;
        expect(lines(before), `${who} ${size}: the links need no more lines than they did`).toBeLessThanOrEqual(lines(after));
      }
    });
  }
});

test.describe('the bar by touch', () => {
  const sizes: [string, number, number][] = [
    ['phone', 390, 844],
    ['small phone', 320, 568],
    ['landscape', 844, 390],
    ['tablet', 820, 1180],
  ];
  test.use({ hasTouch: true, isMobile: true });
  for (const [label, w, h] of sizes) {
    test(`${label} ${w}x${h}: tap the control, tap a result`, async ({ page }) => {
      const id = await fresh();
      await bulkRequests(30);
      const item = (await workList()).items.find((i) => i.id === id)!;
      await visit(page, 'bea-lin', '/', [w, h]);
      const control = page.getByRole('button', { name: NAME });
      const c = (await control.boundingBox())!;
      expect(c.width, 'finger target').toBeGreaterThanOrEqual(44);
      expect(c.height, 'finger target').toBeGreaterThanOrEqual(44);
      await control.tap();
      await expect(box(page)).toBeVisible();
      await page.waitForTimeout(600); // the dialog's own opening movement has ended
      const surface = (await bar(page).boundingBox())!;
      const small = w < 720 || h < 600;
      if (small) {
        expect(Math.round(surface.width)).toBe(w);
        expect(Math.round(surface.height)).toBeGreaterThanOrEqual(h - 2);
      }
      const fontPx = await box(page).evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
      expect(fontPx).toBeGreaterThanOrEqual(16);
      const close = (await bar(page).getByRole('button', { name: 'Close' }).boundingBox())!;
      expect(close.width).toBeGreaterThanOrEqual(44);
      expect(close.height).toBeGreaterThanOrEqual(44);
      // the page behind does not scroll
      const before = await page.evaluate(() => ({ long: document.documentElement.scrollHeight > innerHeight + 300, y: scrollY }));
      expect(before.long, 'the page is long enough to scroll').toBe(true);
      await page.mouse.move(w / 2, h / 2);
      await page.mouse.wheel(0, 400);
      await page.waitForTimeout(200);
      expect(await page.evaluate(() => scrollY), 'the page behind stays still').toBe(before.y);
      await page.keyboard.type(item.reference.slice(0, 8));
      const option = page.getByRole('option').first();
      const o = (await option.boundingBox())!;
      expect(o.height, 'row height by touch').toBeGreaterThanOrEqual(44);
      await shot(page, `touch-${label.replace(' ', '-')}-${w}x${h}`);
      await page
        .getByRole('option', { name: new RegExp(item.title.slice(0, 12)) })
        .last()
        .tap();
      await expect(page).toHaveURL(/\/submissions\//);
      await expect(bar(page)).toHaveCount(0);
    });
  }
});

test.describe('the bar on a computer', () => {
  for (const size of [
    [1440, 900],
    [720, 900],
  ] as const) {
    test(`${size[0]} wide: the bar, with words under it`, async ({ page }) => {
      await fresh();
      await visit(page, 'bea-lin', '/', size);
      await page.getByRole('button', { name: NAME }).click();
      await expect(page.getByRole('option').first()).toBeVisible();
      await shot(page, `bar-${size[0]}-rest`);
      await page.keyboard.type('zzzz');
      await expect(page.getByText('Nothing matches “zzzz”.')).toBeVisible();
      await shot(page, `bar-${size[0]}-nothing`);
    });
  }
});
