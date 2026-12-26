// ARCH-all-screens S24, acceptance 1: one request followed through its whole life as the requester, in the browser. Staff steps go through the
// API (the coordinator, the IT domains, the admin). At each stage the line on Home and the line on the request page are said, and true, and the
// bars on Home agree with the picture on the request page. Words: components/submission/whereLine.ts. Helpers: support/requester.ts.
import { expect, test, type Page } from '@playwright/test';
import { ALL_NINE, ask, barsOf, decide, freshServer, homeLine, hooks, inReview, lanesOf, make, note, openHome, openRequest, reopen, requestLine, rowOf, sign, squash, todayShort, toGovernance } from './support/requester.ts';

hooks('home-life');
test.beforeAll(freshServer);

const TITLE = 'Ward whiteboards on shared screens';

/** Home and the request page side by side: their lines, and whether the bars of Home are the picture of the request page. */
async function both(page: Page, id: string, title = TITLE): Promise<{ home: string; req: string; bars: Record<string, number>; lanes: Record<string, number>; sentence: string | null }> {
  await openHome(page);
  await expect(rowOf(page, title)).toBeVisible();
  // "Questions left" of a draft is read after the list: wait for the line to stop changing
  let home = await homeLine(page, title);
  for (let i = 0; i < 20; i++) {
    await page.waitForTimeout(250);
    const again = await homeLine(page, title);
    if (again === home && !/^Draft\. Not sent yet/.test(again)) break;
    home = again;
  }
  const { drawn, sentence } = await barsOf(rowOf(page, title));
  await openRequest(page, id);
  const req = await requestLine(page);
  const { counts } = await lanesOf(page).catch(() => ({ counts: {} as Record<string, number> }));
  return { home, req, bars: drawn, lanes: counts, sentence };
}

test('1: a request through its whole life, as its requester sees it', async ({ page }) => {
  test.setTimeout(240_000);
  // draft
  const id = await make(TITLE, true);
  let s = await both(page, id);
  note(1, 'draft', s);
  expect(s.home).toMatch(/^Draft\. (Not sent yet\.|\d+ questions? left\.|Ready to check and send\.)/);
  expect(s.req).toMatch(/^Draft\. (Not sent yet\.|\d+ questions? left\.|Ready to check and send\.)/);
  expect(s.home.match(/\d+ questions? left/)?.[0]).toBe(s.req.match(/\d+ questions? left/)?.[0]);
  expect(Object.keys(s.bars)).toEqual([]);
  await expect(page.getByRole('group', { name: 'Where the request is' })).toHaveCount(0);

  // sent: the coordinator has it. (A draft cannot be sent from the API without its answers, so a sent twin is made and followed from here.)
  const sent = await make(TITLE + ' sent');
  s = await both(page, sent, TITLE + ' sent');
  note(1, 'sent', s);
  expect(s.home).toMatch(/^With the intake coordinator, today\. ITR-\d{4}-\d{4}$/);
  expect(s.req).toMatch(/^With the intake coordinator, today\. Next, they decide who reviews it\./);
  expect(Object.keys(s.bars)).toEqual([]);

  // more information asked, answered from Home
  await ask(sent);
  await openRequest(page, sent);
  const askedOnPage = await requestLine(page);
  note(1, 'asked, on the request page', askedOnPage);
  expect(askedOnPage).toMatch(/^Bea Lin asked you 1 question, today\. The request waits until you answer\./);
  await openHome(page);
  const asked = await homeLine(page, TITLE + ' sent');
  note(1, 'asked, on Home', asked);
  expect(asked).toMatch(/^(Bea Lin asked you|You were asked) 1 question, today\./);
  await expect(page.getByRole('heading', { level: 2, name: 'Needs you' })).toBeVisible();
  const answer = page.getByRole('button', { name: /^Answer 1 question: / });
  await expect(answer).toHaveCount(1);
  await answer.click();
  await expect(page).toHaveURL(/\/respond$/);
  // the reply is one page (S29): the reply box, then Send
  await page.getByRole('textbox', { name: /Your response to the/ }).fill('Nurses on four wards, and the ward clerks read it each morning.');
  await page.getByRole('button', { name: /^Send my answers/ }).click();
  await expect(page).toHaveURL(/\/sent$/, { timeout: 15_000 });
  s = await both(page, sent, TITLE + ' sent');
  note(1, 'answered', s);
  expect(s.home).toMatch(/^With the intake coordinator, today\./);

  // IT domains: none, some, all signed off, with a comment
  await inReview(sent, ALL_NINE);
  s = await both(page, sent, TITLE + ' sent');
  note(1, 'nine asked', s);
  expect(s.home).toMatch(/^With 9 IT domains, none signed off yet\./);
  expect(s.req).toMatch(/^With 9 IT domains, none signed off yet\. Next, a governance body decides\./);
  expect(s.bars).toEqual({ waiting: 9 });
  expect(s.lanes).toEqual({ waiting: 9 });
  expect(s.sentence).toMatch(/^9 IT domains: 9 waiting/);

  await sign(sent, 'security', 'The signs stay inside the hospital network.');
  await sign(sent, 'legal', 'No contract is needed.');
  s = await both(page, sent, TITLE + ' sent');
  note(1, 'two signed', s);
  expect(s.home).toMatch(/^With 9 IT domains, 2 signed off\./);
  expect(s.req).toMatch(/^With 9 IT domains, 2 signed off\./);
  expect(s.bars['signedOff']).toBe(2);
  expect(s.lanes['signedOff']).toBe(2);
  for (const k of ['signedOff', 'working', 'waiting', 'again']) expect(s.bars[k] ?? 0, `the bars and the picture agree on "${k}"`).toBe(s.lanes[k] ?? 0);
  // the comment is behind the name of the domain
  await page.getByRole('button', { name: /^Security: why/ }).click();
  await expect(page.getByRole('dialog').getByText('The signs stay inside the hospital network.')).toBeVisible();
  await page.keyboard.press('Escape');

  for (const d of ALL_NINE.filter((x) => x !== 'security' && x !== 'legal')) await sign(sent, d);
  s = await both(page, sent, TITLE + ' sent');
  note(1, 'all signed', s);
  expect(s.home).toMatch(/^With 9 IT domains, all signed off\./);
  expect(s.req).toMatch(/^With 9 IT domains, all signed off\. Next, the intake coordinator sends it to governance\./);
  expect(s.bars).toEqual({ signedOff: 9 });
  expect(s.lanes).toEqual({ signedOff: 9 });

  // governance, with its body named
  await toGovernance(sent, 'eac');
  s = await both(page, sent, TITLE + ' sent');
  note(1, 'governance', s);
  expect(s.home).toMatch(/^With governance \(EAC\), today\./);
  expect(s.req).toMatch(/^With governance \(EAC\), today\. Next, you read the decision here\./);
  expect(s.bars).toEqual({ signedOff: 9 });

  // decided
  await decide(sent, 'approved');
  s = await both(page, sent, TITLE + ' sent');
  note(1, 'decided', s);
  expect(s.home).toMatch(new RegExp(`^Approved by EAC on ${todayShort()}\\.`));
  expect(s.req).toMatch(new RegExp(`^Approved by EAC on ${todayShort()}\\.`));

  // reopened: no old decision anywhere
  await reopen(sent);
  s = await both(page, sent, TITLE + ' sent');
  note(1, 'reopened', s);
  expect(s.home).toMatch(/^With the intake coordinator, today\./);
  expect(s.req).toMatch(/^Reopened\. It is with the intake coordinator again\./);
  await openRequest(page, sent);
  const text = squash(await page.locator('main').innerText());
  expect(text, 'the old decision is gone from the request page').not.toMatch(/Approved|EAC|What was the decision/);
  await openHome(page);
  expect(squash(await rowOf(page, TITLE + ' sent').innerText()), 'and from Home').not.toMatch(/Approved|EAC/);
});
