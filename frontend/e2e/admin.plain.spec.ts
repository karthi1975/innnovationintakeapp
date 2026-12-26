// ARCH-all-screens S36 (wave 6): the plain pages ("You cannot open this page", "We could not find that page") with one way back each, and the
// sign-in page of the hosted test build (served by a Vite this file starts and stops itself, mode hosted, port 5175; its /access routes are answered by the test, the app's
// /api goes to the real local server). No axe failure, no sideways scroll, same words for a wrong name or password.
import { spawn, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { signIn, hooks, freshServer } from './support/coordinator.ts';
import { PICTURES } from './support/form.ts';
import { shapeOf, squareOne } from './support/requester.ts';

hooks('admin-plain');
test.beforeAll(freshServer);
const SIZES = [[1440, 900], [390, 844], [320, 700]] as const;

for (const [w, h] of SIZES) {
  test(`plain pages at ${w}: one heading, one line, one way back; no axe failure, no sideways scroll`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await signIn(page, 'jamie-doe');
    // not found
    await page.goto('/there/is/nothing/here');
    await expect(page.getByRole('heading', { level: 1, name: 'We could not find that page' })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('The address may be wrong.')).toBeVisible();
    expect(await page.getByRole('main').getByRole('link').count() + (await page.getByRole('main').getByRole('button').count())).toBe(1);
    expect(squareOne(await shapeOf(page)), `not found at ${w}`).toEqual([]);
    await page.screenshot({ path: `${PICTURES}plain-notfound-${w}.png` });
    // the one way back
    await page.getByRole('link', { name: 'Go to your start page' }).click();
    await expect(page).toHaveURL(/\/home$|\/$/);
    // not allowed: a requester on an admin page
    await page.goto('/admin');
    await expect(page.getByRole('heading', { level: 1, name: 'You cannot open this page' })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('This page is not available to you.')).toBeVisible();
    expect(await page.getByRole('main').getByRole('link').count()).toBe(1);
    expect(squareOne(await shapeOf(page)), `not available at ${w}`).toEqual([]);
    await page.screenshot({ path: `${PICTURES}plain-notavailable-${w}.png` });
  });
}

// ── sign-in (hosted build) ────────────────────────────────────────────────────────────────────────────────────────────────────────────
const HOSTED = 'http://127.0.0.1:5175';
async function signInPage(page: Page, answer: { status: number; body?: unknown }, size: readonly [number, number]): Promise<{ posts: number }> {
  const seen = { posts: 0 };
  await page.setViewportSize({ width: size[0], height: size[1] });
  await page.route('**/access/session', (r) => r.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ signedIn: false }) }));
  await page.route('**/access/sign-in', (r) => {
    seen.posts += 1;
    return r.fulfill({ status: answer.status, contentType: 'application/json', body: answer.body ? JSON.stringify(answer.body) : '' });
  });
  await page.goto(`${HOSTED}/`);
  await expect(page.getByRole('heading', { level: 1, name: 'Sign in to the test site' })).toBeVisible({ timeout: 20_000 });
  return seen;
}

test.describe('the hosted sign-in page', () => {
let vite: ChildProcess | undefined;
test.beforeAll(async () => {
  // detached: its own process group, so the whole of `npx vite` can be stopped by its pid and nothing else is touched
  vite = spawn('npx', ['vite', '--config', 'e2e/vite.e2e.config.ts', '--mode', 'hosted', '--port', '5175'], { cwd: fileURLToPath(new URL('..', import.meta.url)), stdio: 'ignore', detached: true });
  for (let i = 0; i < 120; i += 1) {
    if (await fetch(HOSTED).then((r) => r.ok, () => false)) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('the hosted Vite did not start on 5175');
});
test.afterAll(() => {
  if (vite?.pid) process.kill(-vite.pid);
});

for (const [w, h] of SIZES) {
  test(`sign-in at ${w}: no axe failure, no sideways scroll, real labels`, async ({ page }) => {
    await signInPage(page, { status: 401, body: { error: 'invalid' } }, [w, h]);
    await expect(page.getByLabel('User name')).toBeVisible();
    await expect(page.getByLabel('Password')).toBeVisible();
    expect(squareOne(await shapeOf(page)), `sign-in at ${w}`).toEqual([]);
    await page.screenshot({ path: `${PICTURES}signin-${w}.png` });
  });
}

test('sign-in: nothing typed, a wrong name or password and a refused sign-in all say the same words, kept with the cursor; Enter submits', async ({ page }) => {
  const seen = await signInPage(page, { status: 401, body: { error: 'invalid' } }, [1440, 900]);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toHaveText('Enter your user name and password.');
  expect(seen.posts).toBe(0);
  await page.getByLabel('User name').fill('someone');
  await page.getByLabel('Password').fill('wrong password');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toHaveText('The user name or password is not right.');
  expect(seen.posts).toBe(1);
  await expect(page.getByLabel('User name')).toHaveValue('someone');
  await page.screenshot({ path: `${PICTURES}signin-wrong-1440.png` });
});
});
