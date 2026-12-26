// ARCH-all-screens S30 (a): the whole way from Home to the receipt with the keyboard alone (Tab, arrows, Space, Enter, never the mouse), and the reply
// with the keyboard alone. Each stop is checked: the cursor is seen on something (it has a name), and no stop is under the foot. Helpers: support/form.ts.
import { expect, test } from '@playwright/test';
import { ask, DESK, freshServer, hooks, make, note, asRequester } from './support/requester.ts';
import { ws } from './support/coordinator.ts';
import { coveredByFoot, focused, startAtHomeByKeys } from './support/form.ts';

hooks('form-keyboard');
test.beforeAll(freshServer);

test('Home to Sent with the keyboard alone: every part, the check page, Send, the receipt', async ({ page }) => {
  test.setTimeout(180_000);
  await asRequester(page, '/home', DESK);
  const covered: string[] = [];
  const id = await startAtHomeByKeys(page);
  note('keys', 'id', id);
  // the cursor on the check page: Tab from the heading reaches the parts list, the answers (changeable), then the foot
  const stops: string[] = [];
  for (let i = 0; i < 40; i += 1) {
    await page.keyboard.press('Tab');
    const f = await focused(page);
    stops.push(`${f.role}:${f.text || f.name}`);
    const c = await coveredByFoot(page);
    if (c) covered.push(c);
    if (f.inFoot && /^Send /.test(f.text)) break;
  }
  note('keys', 'check page stops', stops);
  expect(covered).toEqual([]);
  const send = await focused(page);
  // what the keys answered routes the request; the number on the button is the number the server records
  const n = /^Send to (?:the intake coordinator|(\d+) IT domains?)$/.exec(send.text);
  expect(n, send.text).not.toBeNull();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Your request was sent' })).toBeVisible({ timeout: 15_000 });
  // the focus is on the receipt (the heading or the page), not lost on <body>
  const after = await focused(page);
  note('keys', 'cursor after Send', after);
  expect(after.tag).not.toBe('body');
  const w = await ws(id);
  // with IT domains the request goes straight to them; with none it waits for the coordinator
  expect(w.stage).toBe(n![1] ? 'domainReview' : 'triage');
  expect(w.routing.routedDomains.length).toBe(Number(n![1] ?? 0));
  await expect(page.getByText('Reference number')).toBeVisible();
  // "See this request" by the keyboard
  for (let i = 0; i < 12; i += 1) {
    await page.keyboard.press('Tab');
    if ((await focused(page)).text === 'See this request') break;
  }
  expect((await focused(page)).text).toBe('See this request');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`/submissions/${id}$`));
});

test('the reply with the keyboard alone: the box, Send, the receipt', async ({ page }) => {
  const id = await make('Reply by keys');
  await ask(id);
  await asRequester(page, `/submissions/${id}/respond`, DESK);
  await expect(page.getByRole('heading', { level: 1, name: 'Answer 1 question' })).toBeVisible();
  const covered: string[] = [];
  const seen: string[] = [];
  for (let i = 0; i < 30; i += 1) {
    await page.keyboard.press('Tab');
    const f = await focused(page);
    seen.push(`${f.role}:${f.name || f.text}`);
    const c = await coveredByFoot(page);
    if (c) covered.push(c);
    if (/Your response to the/.test(f.name)) await page.keyboard.type('Four wards, and the ward clerks read it each morning.');
    if (f.tag === 'button' && /^Send my answers/.test(f.text)) break;
  }
  note('keys', 'reply stops', seen);
  expect(covered).toEqual([]);
  expect((await focused(page)).text).toBe('Send my answers to Bea Lin');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Your answers were sent' })).toBeVisible({ timeout: 15_000 });
  expect((await focused(page)).tag).not.toBe('body');
});
