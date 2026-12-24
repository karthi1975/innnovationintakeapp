// ARCH-all-screens S16: QA-wave2 G2, the walk. In each stage of a request, every button or link the coordinator page offers is pressed once, each on
// a fresh request of that stage (a reason typed and the box confirmed when the press opens one). The page must show no failure after it, and the
// server must have accepted every write the page sent. Nothing is assumed about which steps a stage offers: the page says, the check presses.
// Words and helpers: support/coordinator.ts.
import { expect, test, type Page } from '@playwright/test';
import { fresh, freshServer, hooks, inDomainReview, note, open, post, ws } from './support/coordinator.ts';
import { CONTROL, api } from './support/queues.ts';

hooks('walk');

const FAILED = /Routing can only be changed|That did not work|It was not done|could not|Unavailable|went wrong|not allowed|not available|try again/i;
/** What is offered now: visible, enabled buttons and links of the work pane and the foot, not the way back, the Details dialog or Cancel. */
const OFFERS = `
  (() => {
    const skip = /^(Details|Cancel|Export)|^‹|^Back to the intake coordinator$/;
    const seen = new Map();
    const out = [];
    for (const e of document.querySelectorAll('main button, main a[href], [data-pane-footer] button, [data-pane-footer] a[href]')) {
      if (e.closest('[role="dialog"], header, nav, [data-mock-banner]') || out.some((o) => o.el === e)) continue;
      const r = e.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const text = (e.textContent || '').replace(/\\s+/g, ' ').trim();
      if (text === '' || skip.test(text) || e.hasAttribute('disabled') || e.getAttribute('aria-disabled') === 'true') continue;
      const n = (seen.get(text) ?? 0) + 1;
      seen.set(text, n);
      out.push({ el: e, text, nth: n });
    }
    return out;
  })()
`;
const offered = (page: Page): Promise<{ text: string; nth: number }[]> =>
  page.evaluate(`${OFFERS}.map((o) => ({ text: o.text, nth: o.nth }))`) as Promise<{ text: string; nth: number }[]>;
async function press(page: Page, text: string, nth: number): Promise<boolean> {
  const marked = (await page.evaluate(`(() => { const o = ${OFFERS}.find((x) => x.text === ${JSON.stringify(text)} && x.nth === ${nth}); if (!o) return false; o.el.setAttribute('data-walk', 'now'); return true; })()`)) as boolean;
  if (!marked) return false;
  await page.locator('[data-walk="now"]').click({ timeout: 5000 });
  return true;
}
const said = async (page: Page): Promise<string> => ((await page.locator('main, [role="dialog"], [role="alert"]').allInnerTexts()).join(' ').replace(/\s+/g, ' '));

/** Fresh requests, one for each stage the page has steps for. */
const STAGES: { name: string; make: () => Promise<string> }[] = [
  { name: 'triage', make: () => fresh() },
  { name: 'triage, with kept checks', make: () => fresh(true) },
  {
    name: 'triage, two IT domains routed',
    make: async () => {
      const id = await fresh();
      await post(`/api/submissions/${id}/routing/add`, 'bea-lin', { domains: ['security', 'applications'], reason: 'Made up for the check.', expectedVersion: (await ws(id)).version });
      return id;
    },
  },
  { name: 'domain review', make: () => inDomainReview(['security', 'legal']) },
  {
    name: 'domain review, after a removal',
    make: async () => {
      // removed in triage (the only stage that allows it), then sent: the page then offers a way to put the domain back
      const id = await fresh();
      await post(`/api/submissions/${id}/routing/add`, 'bea-lin', { domains: ['security', 'applications'], reason: 'Made up for the check.', expectedVersion: (await ws(id)).version });
      await api(`/api/submissions/${id}/routing/applications`, 'bea-lin', { method: 'PUT', body: { kind: 'override', routed: false, reason: 'Not an application.', expectedVersion: (await ws(id)).version } });
      await post(`/api/submissions/${id}/transitions`, 'bea-lin', { transitionId: 'sendToDomains', expectedVersion: (await ws(id)).version });
      return id;
    },
  },
  {
    name: 'domain review, a domain says it is not for them',
    make: async () => {
      const id = await inDomainReview(['security', 'legal']);
      await post(`/api/submissions/${id}/domains/legal/misroute-flags`, 'reviewer-legal', { reason: 'Not for Legal.' });
      return id;
    },
  },
  { name: 'governance', make: async () => ((await (await fetch(`${CONTROL}/staged?to=governance`)).json()) as string[])[0]! },
  { name: 'decided', make: async () => ((await (await fetch(`${CONTROL}/staged?to=decided`)).json()) as string[])[0]! },
  {
    name: 'waiting for the requester (more information asked)',
    make: async () => {
      const id = await fresh();
      await post(`/api/submissions/${id}/transitions`, 'bea-lin', { transitionId: 'requestInfo', reason: 'Please say more.', expectedVersion: (await ws(id)).version });
      return id;
    },
  },
  {
    name: 'disqualified',
    make: async () => {
      const id = await fresh();
      await post(`/api/submissions/${id}/transitions`, 'bea-lin', { transitionId: 'disqualify', reason: 'Not for us.', expectedVersion: (await ws(id)).version });
      return id;
    },
  },
];

test.describe('QA-wave2, G2 walk: every step offered is accepted', () => {
  test.beforeAll(freshServer);
  test.describe.configure({ timeout: 600_000 });

  for (const stage of STAGES) {
    test(`${stage.name}: each offered step, pressed once on its own request, is accepted`, async ({ page }) => {
      const first = await stage.make();
      await open(page, first);
      await page.waitForTimeout(800);
      const list = await offered(page);
      note(`walk ${stage.name}`, 'offered', list.map((o) => `${o.text} #${o.nth}`));
      expect(list.length, `the page offers something in "${stage.name}"`).toBeGreaterThan(0);
      const wrong: string[] = [];
      for (const [i, o] of list.entries()) {
        const id = i === 0 ? first : await stage.make();
        if (i > 0) {
          await page.goto('about:blank');
          await open(page, id);
          await page.waitForTimeout(800);
        }
        const writes: { m: string; path: string; status: number }[] = [];
        page.on('response', (r) => {
          const q = r.request();
          if (q.method() !== 'GET' && new URL(r.url()).pathname.startsWith('/api/')) writes.push({ m: q.method(), path: new URL(r.url()).pathname.replace(id, ':id'), status: r.status() });
        });
        let did = false;
        try {
          did = await press(page, o.text, o.nth);
          if (did) {
            const box = page.getByRole('textbox').last();
            if (await box.isVisible().catch(() => false)) {
              await box.fill('A reason made up for the check.');
              const room = box.locator('xpath=ancestor::*[.//button[not(contains(normalize-space(.), "Cancel"))]][1]');
              const confirm = room.getByRole('button').filter({ hasNotText: /^Cancel$/ }).last();
              await confirm.click({ timeout: 4000 }).catch(() => undefined);
            }
            await page.waitForTimeout(1500);
          }
        } catch (e) {
          wrong.push(`"${o.text}": the press itself failed (${String(e).slice(0, 120)})`);
        }
        const failed = did ? (await said(page)).match(FAILED)?.[0] ?? '' : '';
        const refused = writes.filter((w) => w.status >= 400);
        note(`walk ${stage.name}`, `pressed "${o.text}"`, { did, failed, writes: writes.map((w) => `${w.m} ${w.path} ${w.status}`) });
        if (!did) wrong.push(`"${o.text}": no longer offered on a fresh request of the same stage`);
        if (failed !== '') wrong.push(`"${o.text}": the page says "${failed}"`);
        if (refused.length > 0) wrong.push(`"${o.text}": the server refused ${refused.map((w) => `${w.m} ${w.path} ${w.status}`).join(', ')}`);
        page.removeAllListeners('response');
      }
      expect(wrong, wrong.join('\n')).toEqual([]);
    });
  }
});
