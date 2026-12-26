// ARCH-all-screens S30 (e), the rest of the reply: the old answer is quoted under its question; an answer changed in the reply that opens a round 1
// question shows that question directly under it, and Send waits for it; a reply taken but lost, with a new question asked meanwhile, says so on Reload.
import { expect, test, type Page } from '@playwright/test';
import { REVIEW_API } from './support/domainReview.ts';
import { history, post, ws } from './support/coordinator.ts';
import { ask, asRequester, DESK, freshServer, hooks, make, note } from './support/requester.ts';

hooks('reply-changed');
test.beforeAll(freshServer);

/** Replies the server holds, from its history. */
async function sentReplies(id: string): Promise<number> {
  return (await history(id)).filter((e) => /respondInfo|responded|info\.response|answered/i.test(e.action)).length;
}
const send = (page: Page) => page.getByRole('button', { name: 'Send my answers to Bea Lin' });
async function askAbout(id: string, questionId: string, message: string): Promise<void> {
  await post(`/api/submissions/${id}/transitions`, 'bea-lin', { transitionId: 'requestInfo', reason: message, askedQuestionIds: [questionId], expectedVersion: (await ws(id)).version });
}

test('the old answer is quoted under the question: You answered “…” Is that still right?', async ({ page }) => {
  const id = await make('Quoted old answer');
  await ask(id);
  await asRequester(page, `/submissions/${id}/respond`, DESK);
  await expect(page.getByText(/You answered “.+” Is that still right\?/)).toHaveCount(1);
  note('changed', 'the quote', (await page.getByText(/You answered “/).first().innerText()).slice(0, 200));
});

test('an answer changed in the reply opens a round 1 question directly under it, and Send waits for it', async ({ page }) => {
  const id = await make('Changed in the reply');
  await askAbout(id, 'route.existingService', 'Can an existing service do this?');
  await asRequester(page, `/submissions/${id}/respond`, DESK);
  const group = page.getByRole('radiogroup', { name: /existing, approved IT service/ });
  await expect(group.getByRole('radio', { name: 'Yes' })).toBeChecked();
  await page.getByRole('textbox', { name: /Your response to the/ }).fill('It cannot, so it is new work.');
  await expect(send(page)).toBeEnabled();
  await group.getByRole('radio', { name: 'No' }).check();
  // the question the change opens stands directly under the changed one, marked new
  const opened = page.getByRole('radiogroup', { name: /hosted or operated/ });
  await expect(opened).toBeVisible();
  const order = await page.evaluate(() => {
    const qs = [...document.querySelectorAll<HTMLElement>('main [data-question-id]')].map((q) => q.dataset['questionId']!);
    return qs;
  });
  note('changed', 'order of the questions', order);
  const at = order.indexOf('route.existingService');
  expect(order[at + 1]).toMatch(/^route\./);
  await expect(page.getByText('New question').first()).toBeVisible();
  // Send waits for it: pressed, it is refused and the cursor goes to the new question
  await send(page).click({ force: true });
  await expect(page.getByText('Error:', { exact: true })).toHaveCount(1);
  await expect(opened.getByRole('radio').first()).toBeFocused();
  expect((await ws(id)).stage).toBe('moreInfo'); // not sent: the request still waits for the answers
  await opened.getByRole('radio', { name: 'No' }).check();
  await expect(page.getByText('Saved').first()).toBeVisible();
  await send(page).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Your answers were sent' })).toBeVisible({ timeout: 15_000 });
  await page.screenshot({ path: `${process.env['FORM_PICTURES'] ?? ''}reply-opened-1440.png`, fullPage: true }).catch(() => undefined);
});

test('taken, the answer lost, and a new question asked meanwhile: Reload says the answers were sent and something new was asked; /sent says there is a question', async ({ page }) => {
  const id = await make('Sent and asked again');
  await ask(id);
  await asRequester(page, `/submissions/${id}/respond`, DESK);
  await page.getByRole('textbox', { name: /Your response to the/ }).fill('The first reply.');
  await expect(page.getByText('Saved').first()).toBeVisible();
  let n = 0;
  await page.route(/\/api\/submissions\/[^/]+\/transitions$/, async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    n += 1;
    if (n > 1) return route.fallback();
    await route.fetch({ url: `${REVIEW_API}${new URL(route.request().url()).pathname}` });
    return route.abort('failed');
  });
  await send(page).click();
  await expect(page.getByText('We could not tell whether it was sent.').first()).toBeVisible();
  // meanwhile the coordinator reads the reply and asks something else
  await askAbout(id, 'basics.expectedOutcome', 'And what would you expect to change?');
  await page.getByRole('button', { name: 'Reload', exact: true }).first().click();
  // the answers were sent: the page says so, says that something new was asked, and shows the new question on the same page, with an empty reply box
  await expect(page.getByText('Your answers were sent. Bea Lin has asked something new.').first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('The new question is on this page.')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Answer 1 question' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: /Your response to the/ })).toHaveValue('');
  expect(n).toBe(1);
  expect(await sentReplies(id)).toBe(1);
  // opened again later, the receipt says there is a question
  await page.goto(`/submissions/${id}/sent`);
  await expect(page.getByText(/Bea Lin has a question for you\./)).toBeVisible({ timeout: 15_000 });
  await page.screenshot({ path: `${process.env['FORM_PICTURES'] ?? ''}sent-question-1440.png`, fullPage: true }).catch(() => undefined);
});

test('a save that fails ends the press of Send: "not all saved yet, so nothing was sent", the words stay, the save is retried, and it is never sent by itself', async ({ page }) => {
  const id = await make('Save fails at Send');
  await ask(id);
  await asRequester(page, `/submissions/${id}/respond`, DESK);
  const box = page.getByRole('textbox', { name: /Your response to the/ });
  await box.fill('Words typed just before the save failed.');
  let sends = 0;
  await page.route(/\/api\/submissions\/[^/]+\/answers$/, (route) => (route.request().method() === 'PATCH' ? route.abort('failed') : route.fallback()));
  await page.route(/\/api\/submissions\/[^/]+\/transitions$/, (route) => {
    if (route.request().method() === 'POST') sends += 1;
    return route.fallback();
  });
  await expect(send(page)).toBeEnabled();
  await send(page).click();
  await expect(page.getByText('Your answers are not all saved yet, so nothing was sent.').first()).toBeVisible({ timeout: 15_000 });
  await expect(box).toHaveValue('Words typed just before the save failed.');
  expect(sends).toBe(0);
  // the connection of the save comes back: the save goes through by itself, the reply is not sent by itself
  await page.unroute(/\/api\/submissions\/[^/]+\/answers$/);
  const again = page.getByRole('button', { name: /Try again/ });
  note('changed', 'Try again offered', await again.count());
  if ((await again.count()) > 0) await again.first().click();
  await page.waitForTimeout(6000);
  note('changed', 'page after the connection came back', (await page.locator('main').innerText()).replace(/\s+/g, ' ').slice(0, 700));
  await expect(page.getByText('Saved').first()).toBeVisible({ timeout: 20_000 });
  expect(sends).toBe(0);
  expect(await sentReplies(id)).toBe(0);
  await send(page).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Your answers were sent' })).toBeVisible({ timeout: 15_000 });
  expect(sends).toBe(1);
});
