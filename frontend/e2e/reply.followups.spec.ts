// ARCH-all-screens S30 (e): a reply with approved follow-ups (staff approve AI proposals by the API), "I can't answer this", and a second round.
// Runs on the first server (3101, the real API over sample data): the sample request "Wayfinding kiosk for the east tower" has three AI proposals.
// This file uses that one request, in order (round 1, then round 2). Words: the page's own. Server state is read back from /follow-ups and /workspace.
import { expect, test, type Page } from '@playwright/test';
import { API, signInAs } from './support/app.ts';
import { note } from './support/coordinator.ts';
import { PICTURES } from './support/form.ts';

test.describe.configure({ mode: 'serial' });
let id = '';
let followUp: string[] = [];

async function call<T = unknown>(path: string, as: string, method = 'GET', body?: unknown): Promise<T> {
  const res = await fetch(`${API}${path}`, { method, headers: { 'X-Local-Persona': as, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
  if (!res.ok) throw new Error(`${method} ${path} answered ${res.status}: ${await res.text()}`);
  return (await res.json()) as T;
}
/** What the server keeps for the follow-ups, as the staff view of the request returns it (question id -> value). */
async function storedFollowUpAnswers(): Promise<Record<string, unknown>> {
  const v = await call<{ submission: { answers: Record<string, unknown> } }>(`/api/submissions/${id}`, 'bea-lin');
  const entries = Object.entries(v.submission.answers);
  return Object.fromEntries(entries.filter(([k]) => k.startsWith('fu.')));
}
const version = async (): Promise<number> => (await call<{ version: number }>(`/api/submissions/${id}/workspace`, 'bea-lin')).version;
const followUps = () => call<{ proposals: { suggestionId: string; label: string }[]; followUps: { id: string; status: string; label: string }[] }>(`/api/submissions/${id}/follow-ups`, 'bea-lin');

/** Staff approve the n-th pending proposal, then ask: the asked question and the approved follow-ups go to the requester. */
async function approveAndAsk(proposals: RegExp[], message: string): Promise<string[]> {
  for (const which of proposals) {
    const list = await followUps();
    await call(`/api/submissions/${id}/follow-ups/proposals/${list.proposals.find((p) => which.test(p.label))!.suggestionId}/decision`, 'bea-lin', 'POST', { decision: 'accept', expectedVersion: await version() });
  }
  const ids = (await followUps()).followUps.filter((f) => f.status === 'approved').map((f) => f.id);
  await call(`/api/submissions/${id}/transitions`, 'bea-lin', 'POST', { transitionId: 'requestInfo', reason: message, askedQuestionIds: ['basics.beneficiaries'], followUpIds: ids, expectedVersion: await version() });
  return ids;
}

async function openReply(page: Page, size: readonly [number, number] = [1440, 900]): Promise<void> {
  await signInAs(page, 'jamie-doe');
  await page.setViewportSize({ width: size[0], height: size[1] });
  await page.goto(`/submissions/${id}/respond`);
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 15_000 });
}
/** The n-th "I can't answer this" still on the page (the button of a question already given up is gone). */
const cannot = (page: Page, n: number) => page.getByRole('button', { name: /I can.t answer this/ }).nth(n);
const send = (page: Page) => page.getByRole('button', { name: 'Send my answers to Bea Lin' });

test.beforeAll(async () => {
  const mine = await call<{ items: { id: string; title: string }[] }>('/api/submissions?limit=50', 'jamie-doe');
  id = mine.items.find((i) => /Wayfinding kiosk/.test(i.title))!.id;
});

test('round 1: two approved follow-ups come with the asked question; blocked until every one is answered; one is "I can\'t answer this"; the receipt', async ({ page }) => {
  followUp = await approveAndAsk([/Which entrance/, /Would the kiosk/], 'Two more things, please.');
  // approved and sent: the requester sees them now, not before
  await openReply(page);
  await expect(page.getByRole('heading', { level: 1, name: 'Answer 3 questions' })).toBeVisible();
  await expect(page.getByText('Drafted with AI and checked by the analyst')).toHaveCount(2);
  await expect(page.getByText('Answer every question to send.')).toBeVisible();
  await page.screenshot({ path: `${PICTURES}reply-followups-1440.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: `${PICTURES}reply-followups-390.png`, fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  // blocked: each question that waits is marked, the cursor goes to the first
  await send(page).click({ force: true });
  await expect(page.getByText('Error:', { exact: true })).toHaveCount(3);
  const first = page.getByRole('textbox', { name: /Which entrance/ });
  await expect(first).toBeFocused();
  // "I can't answer this" on the first: the box gives way to "You said: I can't answer this."; "Answer it instead" brings the box back
  await first.fill('Beside the east entrance.');
  await cannot(page, 0).click();
  await expect(page.getByText(/You said: I can.t answer this\./)).toHaveCount(1);
  await expect(page.getByText('Answer every question to send.')).toBeVisible();
  await page.getByRole('button', { name: 'Answer it instead' }).click();
  await expect(first).toBeEnabled();
  note('followups', 'what the box holds after "Answer it instead"', await first.inputValue());
  await first.fill('Beside the east entrance.');
  // the second follow-up (yes or no) is the one that cannot be answered
  await cannot(page, 1).click();
  await expect(page.getByText(/You said: I can.t answer this\./)).toHaveCount(1);
  await page.getByRole('textbox', { name: /Your response to the/ }).fill('The reply, in words.');
  await expect(page.getByText('Saved').first()).toBeVisible();
  await expect(page.getByText('Answer every question to send.')).toHaveCount(0);
  await send(page).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Your answers were sent' })).toBeVisible({ timeout: 15_000 });
  // the server: both follow-ups answered, the first by text, the second "cannot answer", back with the coordinator
  const after = await followUps();
  note('followups', 'follow-ups after round 1', after.followUps.map((f) => `${f.status}:${f.label.slice(0, 20)}`));
  expect(after.followUps.map((f) => f.status)).toEqual(['answered', 'answered']);
  const w = await call<{ stage: string | { id: string } }>(`/api/submissions/${id}/workspace`, 'bea-lin');
  expect(typeof w.stage === 'string' ? w.stage : w.stage.id).toBe('triage');
  const kept = await storedFollowUpAnswers();
  note('followups', 'answers kept for the follow-ups', kept);
  expect(kept[followUp[0]!]).toBe('Beside the east entrance.');
  expect(kept[followUp[1]!]).toEqual({ cannotAnswer: true });
});

test('round 2: a third follow-up; the first round stands in one closed fold with its answers; the reply box is empty', async ({ page }) => {
  const [third] = (await approveAndAsk([/Who would keep/], 'One more thing, please.')).filter((x) => !followUp.includes(x));
  expect(third).toBeTruthy();
  await openReply(page);
  await expect(page.getByRole('heading', { level: 1, name: 'Answer 2 questions' })).toBeVisible();
  await expect(page.getByText('Drafted with AI and checked by the analyst')).toHaveCount(1);
  await expect(page.getByRole('textbox', { name: /Your response to the/ })).toHaveValue('');
  const fold = page.locator('details').filter({ hasText: /Earlier questions \(\d+\)/ });
  await expect(fold).toBeVisible();
  await expect(fold).not.toHaveAttribute('open', '');
  await fold.locator('summary').click();
  await expect(fold.getByText('The reply, in words.')).toBeVisible();
  note('followups', 'round 1 in the fold', (await fold.innerText()).replace(/\s+/g, ' ').slice(0, 500));
  await page.screenshot({ path: `${PICTURES}reply-round2-1440.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: `${PICTURES}reply-round2-390.png`, fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  // the follow-up of this round is answered, the asked question keeps its answer, and Send goes
  await page.getByRole('textbox', { name: /Who would keep the clinic list/ }).fill('The clinic managers.');
  await page.getByRole('textbox', { name: /Your response to the/ }).fill('The second reply.');
  await expect(page.getByText('Saved').first()).toBeVisible();
  await send(page).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Your answers were sent' })).toBeVisible({ timeout: 15_000 });
  const after = await followUps();
  expect(after.followUps.map((f) => f.status)).toEqual(['answered', 'answered', 'answered']);
});

test('the receipt after a reply, opened again: the same words', async ({ page }) => {
  await signInAs(page, 'jamie-doe');
  await page.goto(`/submissions/${id}/sent`);
  await expect(page.getByRole('heading', { level: 1, name: /sent/ })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('Reference number')).toBeVisible();
});
