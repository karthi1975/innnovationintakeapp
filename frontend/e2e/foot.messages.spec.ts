// QA-known-problems 13: in a low window (1440 x 700, 1440 x 900) what went wrong with a step is said whole, in sight, beside the button that was
// pressed: the reviewer's sign-off, the coordinator's steps, the decision. The cursor stays where it was and the button stays in sight.
import { expect, test, type Page } from '@playwright/test';
import { W, fresh, freshServer, hooks, open, post, ws } from './support/coordinator.ts';
import { openReview, requestId, workPane } from './support/domainReview.ts';
import { openGovernance, outcome, recordButton, staged } from './support/governance.ts';
import { api, versionOf } from './support/queues.ts';

hooks('footMessages');
test.beforeAll(freshServer);

const SIZES = [[1440, 700], [1440, 900]] as const;

interface Seen {
  /** How many pixels of each message in the foot are out of sight (above, below), and its first words. */
  messages: { says: string; hidden: number }[];
  /** The same for the button that was pressed. */
  button: number;
  focus: string;
  foot: number;
}
/** `area`: the foot, or the work pane for a step that opens there. */
const look = (page: Page, button: string, area: string): Promise<Seen> =>
  page.evaluate(([name, at]) => {
    const foot = [...document.querySelectorAll<HTMLElement>(at!)].at(-1)!;
    const f = foot.getBoundingClientRect();
    const top = Math.max(0, f.top);
    const bottom = Math.min(window.innerHeight, f.bottom);
    // a message that stays at the top of the foot hides what is scrolled under it
    const stays = foot.querySelector('[data-foot-stays]');
    const hidden = (el: Element): number => {
      const r = el.getBoundingClientRect();
      const from = stays && !stays.contains(el) ? Math.max(top, stays.getBoundingClientRect().bottom) : top;
      return Math.round(Math.max(0, from - r.top) + Math.max(0, r.bottom - bottom));
    };
    const text = (el: Element | null): string => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
    const pressed = [...foot.querySelectorAll('button')].find((b) => text(b) === name)!;
    return {
      messages: [...foot.querySelectorAll('[role="alert"]')].map((a) => ({ says: text(a).slice(0, 40), hidden: hidden(a) })),
      button: hidden(pressed),
      focus: text(document.activeElement),
      foot: Math.round(f.height),
    };
  }, [button, area] as const);
const check = async (page: Page, button: string, says: RegExp[], area = W.foot, cursorOn = button): Promise<void> => {
  for (const s of says) await expect(page.locator(area).last().getByRole('alert').filter({ hasText: s })).toHaveCount(1, { timeout: 15_000 });
  await page.waitForTimeout(400);
  const seen = await look(page, button, area);
  expect(seen.messages.filter((m) => m.hidden > 1), 'every message is whole and in sight').toEqual([]);
  expect(seen.button, 'the button that was pressed is in sight').toBeLessThanOrEqual(1);
  expect(seen.focus, 'the cursor is where it was').toBe(cursorOn);
};

for (const size of SIZES) {
  test.describe(`at ${size.join(' x ')}`, () => {
    test('a sign-off that was refused, with a comment typed', async ({ page }) => {
      await openReview(page, 'data', await requestId('data', 'ITR-2026-0001'), size);
      const answer = workPane(page).locator('[data-question-id] textarea').first();
      await answer.fill('Small. A few hundred rows a week.');
      await answer.press('Tab');
      const name = await page.getByRole('button', { name: /^Sign off for / }).innerText();
      const sign = page.getByRole('button', { name });
      await expect(sign).not.toHaveAttribute('aria-disabled', 'true', { timeout: 15_000 });
      await page.getByRole('textbox', { name: /^Comment/ }).fill('Please keep it to one unit.');
      await page.route(/\/sign-?off$/i, (r) => (r.request().method() === 'GET' ? r.fallback() : r.fulfill({ status: 409, json: { error: { code: 'CONFLICT', message: 'Changed.', requestId: 'x' } } })));
      await sign.click();
      await check(page, name, [/^It was not signed off\./]);
    });

    test('a step with a box that somebody else overtook: both messages', async ({ page }) => {
      const id = await fresh();
      await open(page, id, 'bea-lin', size);
      await page.getByRole('button', { name: W.ask }).click();
      await page.getByRole('textbox', { name: /^Your message to/ }).fill('Do you need them by a certain day?');
      await post(`/api/submissions/${id}/routing/add`, 'ada-park', { domains: ['security'], reason: 'The tool holds names.', expectedVersion: (await ws(id)).version });
      await page.getByRole('button', { name: /^Request more information$/ }).click();
      await check(page, 'Request more information', [/^It was not done\./, /^This request changed\./]);
    });

    test('a step with a box in the work pane that somebody else overtook', async ({ page }) => {
      const id = await fresh();
      await open(page, id, 'bea-lin', size);
      await page.getByRole('button', { name: W.chip('Security') }).first().click();
      await page.getByRole('textbox').last().fill('The tool holds names.');
      await post(`/api/submissions/${id}/routing/add`, 'ada-park', { domains: ['legal'], reason: 'Contracts.', expectedVersion: (await ws(id)).version });
      await page.getByRole('button', { name: 'Add Security', exact: true }).click();
      await check(page, 'Add Security', [/^It was not done\./], '[data-pane-body]');
      await check(page, W.sendToDomains, [/^This request changed\./], W.foot, 'Add Security');
    });

    test('a step without a box that somebody else overtook', async ({ page }) => {
      const id = await fresh();
      await post(`/api/submissions/${id}/routing/add`, 'bea-lin', { domains: ['security'], reason: 'Made up.', expectedVersion: (await ws(id)).version });
      await open(page, id, 'bea-lin', size);
      const send = page.getByRole('button', { name: W.sendToDomains, exact: true });
      await expect(send).not.toHaveAttribute('aria-disabled', 'true');
      await post(`/api/submissions/${id}/routing/add`, 'ada-park', { domains: ['legal'], reason: 'Contracts.', expectedVersion: (await ws(id)).version });
      await send.click();
      await check(page, W.sendToDomains, [/^This request changed\./]);
    });

    test('a decision that somebody else overtook', async ({ page }) => {
      const id = await staged();
      await openGovernance(page, id, 'bea-lin', size);
      await outcome(page, 'Declined').check();
      await api(`/api/submissions/${id}/answers`, 'ada-park', { method: 'PATCH', body: { viewId: 'governanceDecision', answers: { 'gov.decision': 'approved', 'gov.date': '2026-11-05' }, commit: true, expectedVersion: await versionOf(id) } });
      await recordButton(page).click();
      await check(page, 'Record decision', [/^This request changed\./]);
    });

    test('a decision whose answer was lost', async ({ page }) => {
      const id = await staged();
      await openGovernance(page, id, 'bea-lin', size);
      await outcome(page, 'Declined').check();
      await page.route(/\/transitions$/, (r) => r.fulfill({ status: 502, body: '' }));
      await recordButton(page).click();
      await check(page, 'Record decision', [/^We could not confirm/]);
    });
  });
}
