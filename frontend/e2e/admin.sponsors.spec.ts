// ARCH-all-screens S36 (wave 6): the sponsors and request-types pages as the administrator (Ada Park). "Make inactive" acts at once and has Undo (by the
// keyboard too); the list can be found in and filtered; the server's record follows each step. No axe failure at 1440, one column at 390, no
// sideways scroll at 320. Helpers: support/requester.ts (shapeOf, squareOne), support/queues.ts (api).
import { expect, test, type Page } from '@playwright/test';
import { signIn, freshServer, hooks, note } from './support/coordinator.ts';
import { api } from './support/queues.ts';
import { PICTURES } from './support/form.ts';
import { shapeOf, squareOne } from './support/requester.ts';

hooks('admin-pages');
test.beforeAll(freshServer);

interface Sponsor {
  id: string;
  name: string;
  active: boolean;
}
const sponsors = async (): Promise<Sponsor[]> => (await api<{ items: Sponsor[] }>('/api/admin/sponsors', 'ada-park')).items;

async function open(page: Page, path: string, size: readonly [number, number] = [1440, 900]): Promise<void> {
  await page.setViewportSize({ width: size[0], height: size[1] });
  await signIn(page, 'ada-park');
  await page.goto(path);
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 15_000 });
}
const row = (page: Page, name: string) => page.getByRole('list', { name: 'Approved sponsors' }).getByRole('listitem').filter({ hasText: name });

test('sponsors: Make inactive acts at once, says so with Undo, the row says Inactive; Undo brings it back; the server follows both', async ({ page }) => {
  await open(page, '/admin/sponsors');
  const before = await sponsors();
  const target = before.find((s) => s.active)!;
  await expect(row(page, target.name)).toContainText('Active');
  await page.getByRole('button', { name: `Make inactive: ${target.name}` }).click();
  // at once: no dialog, no confirmation step
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const undo = page.getByRole('button', { name: 'Undo' });
  await expect(undo).toBeVisible();
  note('sponsors', 'what the page says after Make inactive', (await page.locator('main').innerText()).replace(/\s+/g, ' ').match(/[^.]*Undo/)?.[0]);
  await expect.poll(async () => (await sponsors()).find((s) => s.id === target.id)!.active).toBe(false);
  await expect(page.getByRole('button', { name: `Make active: ${target.name}` })).toBeVisible();
  await undo.click();
  await expect.poll(async () => (await sponsors()).find((s) => s.id === target.id)!.active).toBe(true);
  await expect(page.getByRole('button', { name: `Make inactive: ${target.name}` })).toBeVisible();
  // after Undo the cursor is on the button of that line
  await expect(page.getByRole('button', { name: `Make inactive: ${target.name}` })).toBeFocused();
});

test('sponsors by the keyboard alone: Tab to Make inactive, Enter, Tab to Undo, Enter; the cursor is never lost', async ({ page }) => {
  await open(page, '/admin/sponsors');
  const target = (await sponsors()).find((s) => s.active)!;
  const sw = page.getByRole('button', { name: `Make inactive: ${target.name}` });
  await sw.focus();
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await sponsors()).find((s) => s.id === target.id)!.active).toBe(false);
  const where = await page.evaluate(() => ({ tag: document.activeElement?.tagName, text: (document.activeElement?.textContent ?? '').trim().slice(0, 40) }));
  note('sponsors', 'cursor after Enter on Make inactive', where);
  expect(where.tag).not.toBe('BODY');
  const undo = page.getByRole('button', { name: 'Undo' });
  await undo.focus();
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await sponsors()).find((s) => s.id === target.id)!.active).toBe(true);
  expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe('BODY');
});

test('sponsors: a made-inactive sponsor stays in the list under Inactive; Find narrows the list; nothing found says so', async ({ page }) => {
  await open(page, '/admin/sponsors');
  const all = await sponsors();
  const target = all.find((s) => s.active)!;
  await page.getByRole('button', { name: `Make inactive: ${target.name}` }).click();
  await expect.poll(async () => (await sponsors()).find((s) => s.id === target.id)!.active).toBe(false);
  const list = page.getByRole('list', { name: 'Approved sponsors' }).getByRole('listitem');
  await page.getByRole('radio', { name: 'Inactive' }).check();
  await expect(list).toHaveCount(all.filter((s) => !s.active).length + 1);
  await expect(row(page, target.name)).toContainText('Inactive');
  await page.getByRole('radio', { name: 'Active', exact: true }).check();
  await expect(row(page, target.name)).toHaveCount(0);
  await expect(list).toHaveCount(all.filter((s) => s.active).length - 1);
  await page.getByRole('radio', { name: 'All' }).check();
  await expect(list).toHaveCount(all.length);
  const find = page.getByRole('textbox', { name: 'Find a sponsor' });
  await find.fill(target.name.split(' ')[0]!.toLowerCase());
  const hit = await list.count();
  expect(hit).toBeGreaterThan(0);
  expect(hit).toBeLessThanOrEqual(all.length);
  await find.fill('zzzz nobody');
  await expect(page.getByText('No sponsors match “zzzz nobody”.')).toBeVisible();
  await find.fill('');
  await page.getByRole('button', { name: `Make active: ${target.name}` }).click();
  await expect.poll(async () => (await sponsors()).find((s) => s.id === target.id)!.active).toBe(true);
});

test('sponsors and request types at 1440, 390 and 320: no axe failure, one column, no sideways scroll, one red button at most', async ({ page }) => {
  for (const [path, tag] of [['/admin/sponsors', 'sponsors'], ['/admin', 'types']] as const) {
    for (const [w, h] of [[1440, 900], [390, 844], [320, 700]] as const) {
      await open(page, path, [w, h]);
      await page.waitForLoadState('networkidle');
      const s = await shapeOf(page);
      note(`${tag}-${w}`, 'shape', s);
      expect(squareOne(s), `${tag} at ${w}`).toEqual([]);
      if (w < 720) {
        // one column: every line of the list is as wide as the list, none beside another
        const sideBySide = await page.evaluate(() => {
          const li = [...document.querySelectorAll<HTMLElement>('main ul li')];
          return li.filter((a, i) => li.some((b, j) => j !== i && Math.abs(a.getBoundingClientRect().top - b.getBoundingClientRect().top) < 4 && a !== b)).length;
        });
        expect(sideBySide, `${tag} at ${w}: lines beside each other`).toBe(0);
      }
      await page.screenshot({ path: `${PICTURES}admin-${tag}-${w}.png`, fullPage: true });
    }
  }
});

test('request types: one line per type with its version and changes, an Edit link; the page says how many', async ({ page }) => {
  await open(page, '/admin');
  const lines = page.getByRole('list', { name: 'Request types' }).getByRole('listitem');
  // The heading stands before the list has arrived.
  await expect(lines.first()).toBeVisible();
  const n = await lines.count();
  expect(n).toBeGreaterThan(0);
  await expect(page.getByText(n === 1 ? '1 request type' : `${n} request types`)).toBeVisible();
  const first = (await lines.first().innerText()).replace(/\s+/g, ' ');
  note('types', 'first line', first);
  expect(first).toMatch(/version|Not ready yet/i);
  await expect(lines.first().getByRole('link', { name: /^Edit/ })).toBeVisible();
});
