// ARCH-all-screens S24, acceptance 2, 3 and 7 for Home: no axe failure, no sideways scroll, at most one red button, nothing cut off, at 320, 390, 768,
// 1024 and 1440, with requests that have 0, 1, 6 and 9 IT domains, a long title and a long governance body name; the keyboard; the picture at 1440.
import { expect, test } from '@playwright/test';
import { DESK, FIVE, LONG_BODY, LONG_TITLE, freshServer, hooks, longBody, note, openHome, rowOf, scenarios, shapeOf, squareOne } from './support/requester.ts';
import { fileURLToPath } from 'node:url';

hooks('home-look');
let ids: Record<string, string> = {};
test.beforeAll(async () => {
  await freshServer();
  ids = await scenarios();
});

for (const size of FIVE) {
  test(`2: Home at ${size[0]}: no axe failure, no sideways scroll, one red button at most, nothing cut off, on every page of the list`, async ({ page }) => {
    await longBody(page);
    await openHome(page, size);
    await expect(rowOf(page, 'Sent and not yet with any IT domain')).toBeVisible({ timeout: 15_000 });
    const found: string[] = [];
    let said = '';
    for (let at = 1; at <= 6; at++) {
      const s = await shapeOf(page);
      note(`2-${size[0]}`, `page ${at}`, s);
      found.push(...squareOne(s).map((x) => `page ${at}: ${x}`));
      said += `\n${await page.locator('main').innerText()}`;
      for (const l of await page.locator('svg[role="img"]').evaluateAll((n) => n.map((e) => e.getAttribute('aria-label') ?? ''))) said += `\n${l}`;
      const next = page.getByRole('button', { name: /^Next/ });
      if (!(await next.isVisible().catch(() => false)) || (await next.isDisabled().catch(() => true)) || (await next.getAttribute('aria-disabled')) === 'true') break;
      await next.click();
    }
    expect(found, `Home at ${size[0]}`).toEqual([]);
    // the long title and the long body are said, whole, and the four sizes of picture are all on the pages that were measured
    expect(said).toContain(LONG_TITLE);
    expect(said).toContain(`With governance (${LONG_BODY})`);
    for (const n of ['1 IT domain:', '6 IT domains:', '9 IT domains:']) expect(said, `a picture of ${n}`).toContain(n);
    expect(said).toContain('Sent and not yet with any IT domain');
  });
}

test('2: the measure can fail: a wide box and a second red button are found', async ({ page }) => {
  await openHome(page, [390, 844]);
  await page.evaluate(() => {
    const d = document.createElement('div');
    d.style.cssText = 'width:900px;height:10px';
    document.body.append(d);
    const b = document.createElement('button');
    b.textContent = 'Fake red';
    b.style.cssText = 'background:rgb(190,0,0);color:white';
    document.querySelector('main')!.append(b);
  });
  const bad = squareOne(await shapeOf(page));
  note('2-self', 'what the measure found', bad);
  expect(bad.some((x) => /sideways/.test(x))).toBe(true);
  expect(bad.some((x) => /red buttons/.test(x))).toBe(true);
});

test('3: red: when something needs the person the red button is that, otherwise it is starting a request; never two, in every state of the list', async ({ page }) => {
  // nothing needs the person: the list without drafts and questions asked
  const listOnly = (u: URL): boolean => u.pathname === '/api/submissions';
  await page.route(listOnly, async (route) => {
    const res = await route.fetch({ url: `http://127.0.0.1:3103/api/submissions${new URL(route.request().url()).search}` });
    const j = (await res.json()) as { items: { stage: { id: string } }[] };
    return route.fulfill({ response: res, json: { ...j, items: j.items.filter((i) => !['draft', 'moreInfo'].includes(i.stage.id)) } });
  });
  await openHome(page);
  await expect(page.getByRole('button', { name: /^Start an? / })).toBeVisible();
  const quiet = await shapeOf(page);
  note(3, 'nothing needs the person', quiet.red);
  expect(quiet.red).toEqual(['Start an IT request']);
  expect(squareOne(quiet)).toEqual([]);
  await page.unroute(listOnly);
  // a first visit: nobody has sent anything
  const other = await page.context().newPage();
  await openHome(other, DESK, 'noor-haddad');
  await expect(other.getByText(/You have not sent a request yet/)).toBeVisible();
  const empty = await shapeOf(other);
  note(3, 'no requests at all', empty.red);
  expect(empty.red).toEqual(['Start an IT request']);
  expect(squareOne(empty)).toEqual([]);
  // something needs the person: the red button is the first thing that does, and starting a request is quiet
  await openHome(page);
  await expect(page.getByRole('button', { name: /^Answer 1 question: / })).toBeVisible();
  const busy = await shapeOf(page);
  expect(busy.red).toEqual(['Answer 1 question']);
  await other.close();
});

test('3: keyboard only: Tab to a request, Enter opens it, the way back is Home', async ({ page }) => {
  await openHome(page);
  const link = page.getByRole('link', { name: 'Six IT domains, three signed' });
  await expect(link).toBeVisible();
  let reached = false;
  for (let i = 0; i < 60 && !reached; i++) {
    await page.keyboard.press('Tab');
    reached = await link.evaluate((e) => e === document.activeElement);
  }
  expect(reached, 'Tab reaches the title of the request').toBe(true);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`/submissions/${ids['six']}$`));
  await expect(page.getByRole('heading', { level: 1, name: /Six IT domains, three signed/ })).toBeVisible();
  await page.getByRole('link', { name: /Home/ }).first().focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/(home)?$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeVisible();
});

test('7: Home at 1440 as Sam Ortiz, for the comparison with the mock-up', async ({ page }) => {
  await openHome(page, DESK, 'sam-ortiz');
  await expect(page.getByRole('heading', { level: 2, name: 'Needs you' })).toBeVisible();
  await page.waitForTimeout(800);
  const dir = fileURLToPath(new URL('.artifacts/', import.meta.url));
  await page.screenshot({ path: `${dir}real-home.png` });
  note(7, 'lines', await page.locator('main li').allInnerTexts());
});
