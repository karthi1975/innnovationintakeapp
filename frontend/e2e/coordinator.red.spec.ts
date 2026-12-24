// ARCH-all-screens S16: check 4d, one red button while ANY step is open. 4a and 4c look at three steps; this goes through every step that opens a box:
// add, remove, back to the rule, the two misroute-flag answers (Remove, Keep; the page offers no "settle" and no "take back" any more: coordinator.walk.spec.ts presses everything offered), request more information, disqualify, undo and the steps in Details; each with the
// box empty and with words typed, at 1366 and 390. Empty: at most one red button. Typed: exactly one, the box's own. Words: support/coordinator.ts.
import { expect, test, type Page } from '@playwright/test';
import { SIZES, W, fresh, freshServer, hooks, inDomainReview, note, open, post, redButtons, ws } from './support/coordinator.ts';
import { api, type Who } from './support/queues.ts';

hooks('red');

interface Case {
  name: string;
  who?: Who;
  make: () => Promise<string>;
  /** Opens the step (a button or chip pressed); answers false when the page does not offer it. */
  open: (page: Page) => Promise<void>;
}
const press = async (page: Page, name: string | RegExp): Promise<void> => {
  await page.getByRole('button', { name }).first().click({ timeout: 6000 });
};
const inTriage = async (domains: string[]): Promise<string> => {
  const id = await fresh();
  if (domains.length > 0) await post(`/api/submissions/${id}/routing/add`, 'bea-lin', { domains, reason: 'Made up for the check.', expectedVersion: (await ws(id)).version });
  return id;
};
const flagged = async (): Promise<string> => {
  const id = await inDomainReview(['security', 'legal']);
  await post(`/api/submissions/${id}/domains/legal/misroute-flags`, 'reviewer-legal', { reason: 'Not for Legal.' });
  return id;
};
const details = async (page: Page, step: string | RegExp): Promise<void> => {
  await press(page, W.details);
  await page.getByRole('dialog').getByRole('button', { name: step }).first().click({ timeout: 6000 });
};

const CASES: Case[] = [
  { name: 'add (a chip)', make: () => inTriage([]), open: (p) => press(p, W.chip('Security')) },
  { name: 'add (a kept check)', make: () => fresh(true), open: (p) => press(p, W.addLegal) },
  { name: 'remove', make: () => inTriage(['security']), open: (p) => press(p, /^Remove Security…/) },
  { name: 'back to the rule', make: () => inTriage(['security']), open: (p) => press(p, /^Back to the rule for Security…/) },
  {
    name: 'take back',
    make: async () => {
      const id = await inTriage(['security', 'applications']);
      await api(`/api/submissions/${id}/routing/applications`, 'bea-lin', { method: 'PUT', body: { kind: 'override', routed: false, reason: 'Not an application.', expectedVersion: (await ws(id)).version } });
      return id;
    },
    open: (p) => press(p, /^Take back the removal of/),
  },
  { name: 'flag: remove', make: flagged, open: (p) => press(p, /^Remove Legal…/) },
  { name: 'flag: keep', make: flagged, open: (p) => press(p, /^Keep Legal…/) },
  { name: 'request more information', make: () => inTriage(['security']), open: (p) => press(p, W.ask) },
  { name: 'disqualify', make: () => inTriage(['security']), open: (p) => press(p, W.disqualify) },
  {
    name: 'undo',
    make: async () => {
      const id = await fresh();
      await post(`/api/submissions/${id}/transitions`, 'bea-lin', { transitionId: 'requestInfo', reason: 'Please say more.', expectedVersion: (await ws(id)).version });
      return id;
    },
    open: (p) => press(p, W.undoOpen),
  },
  { name: 'Details: back to the intake coordinator', make: () => inDomainReview(['security']), open: (p) => details(p, W.backToCoordinator) },
  { name: 'Details: move to another version', who: 'ada-park', make: () => inTriage([]), open: (p) => details(p, W.moveVersion) },
];

test.describe('check 4d: one red button while any step is open', () => {
  test.beforeAll(freshServer);
  for (const size of [SIZES.laptop, SIZES.phone]) {
    for (const c of CASES) {
      test(`4d: ${c.name}, at ${size.join('x')}`, async ({ page }) => {
        await open(page, await c.make(), c.who ?? 'bea-lin', size);
        await page.waitForTimeout(600);
        const bad: string[] = [];
        const count = async (what: string, want: 'one' | 'atMostOne'): Promise<void> => {
          let reds: string[];
          const until = Date.now() + 1500;
          do {
            await page.waitForTimeout(100);
            reds = await redButtons(page);
          } while (Date.now() < until && (want === 'one' ? reds.length !== 1 : reds.length > 1));
          note('4d', `${c.name} ${size.join('x')} ${what} (${want})`, reds);
          if (want === 'one' ? reds.length !== 1 : reds.length > 1) bad.push(`${what}: ${reds.length} red: ${reds.join(' | ')}`);
        };
        await c.open(page);
        await page.waitForTimeout(400);
        await count('open, empty', 'atMostOne');
        const box = page.getByRole('textbox').last();
        if (await box.isVisible().catch(() => false)) {
          await box.fill('A reason made up for the check.');
          await count('open, words typed', 'one');
        } else {
          note('4d', `${c.name} ${size.join('x')}`, 'no box opened');
        }
        expect(bad, bad.join('\n')).toEqual([]);
      });
    }
  }
});
