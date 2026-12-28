// ARCH-all-screens S19, screen 3, when things go wrong: the answer to "Record decision" is lost; a domain withdraws its sign-off while the page is
// open; a colleague records first. Every message must say what is true. Words and helpers: support/governance.ts.
import { expect, test } from '@playwright/test';
import { freshServer, hooks, note, ws } from './support/coordinator.ts';
import { mainText, openGovernance, outcome, recordButton, staged } from './support/governance.ts';
import { REVIEW_API } from './support/domainReview.ts';
import { api, versionOf } from './support/queues.ts';

hooks('governance-trouble');

const UNCONFIRMED = 'We could not confirm that the decision was recorded.';

test.describe('trouble while recording', () => {
  test.beforeAll(freshServer);

  test('the record step reaches the server but its answer is lost: the page does not claim it was not recorded', async ({ page }) => {
    const id = await staged();
    await openGovernance(page, id);
    let offline = false;
    await page.route((u) => u.pathname.startsWith('/api/'), async (route) => {
      const req = route.request();
      if (offline) {
        await new Promise((r) => setTimeout(r, 1500)); // long enough to see the page say it is reading again
        return route.abort('connectionreset');
      }
      if (req.method() === 'POST' && req.url().endsWith('/transitions') && (req.postData() ?? '').includes('recordDecision')) {
        const u = new URL(req.url());
        await route.fetch({ url: `${REVIEW_API}${u.pathname}${u.search}` }); // it reaches the server (the scripted one) and is done there
        return route.abort('connectionreset'); // and the answer is lost
      }
      return route.fallback();
    });
    await outcome(page, 'Approved').check();
    await recordButton(page).click();
    await expect(page.getByText(UNCONFIRMED).first()).toBeVisible({ timeout: 15_000 });
    const lost = await mainText(page);
    note('trouble', 'after the lost answer', lost.match(/We could not confirm.{0,200}/)?.[0]);
    expect(lost, 'it never says nothing was recorded').not.toMatch(/Nothing was recorded|not recorded/i);
    await expect(recordButton(page), 'Record decision cannot be used').toHaveAttribute('aria-disabled', 'true');
    // Reload while still offline keeps that state
    offline = true;
    await page.getByRole('button', { name: 'Reload' }).first().click();
    await expect(page.getByText('Reading the request again…').first(), 'while it reads').toBeVisible({ timeout: 5000 });
    const unread = 'The request could not be read yet. It is still not known whether the decision was recorded. Reload to try reading it again.';
    await expect(page.getByText(unread).first(), 'the failed read says it is still not known').toBeVisible({ timeout: 15_000 }).catch(async (e: unknown) => {
      note('trouble', 'what the page says when the failed read never says so', (await mainText(page)).slice(-450));
      throw e;
    });
    const still = await mainText(page);
    expect(still).not.toMatch(/Nothing was recorded|not recorded/i);
    await expect(recordButton(page)).toHaveAttribute('aria-disabled', 'true');
    // Reload online shows the decision, and "Record decision" is never usable before the decided state shows
    offline = false;
    await page.evaluate(() => {
      const w = window as unknown as { __enabled: string[]; __stop: boolean };
      w.__enabled = [];
      w.__stop = false;
      const loop = (): void => {
        const decided = document.body.innerText.includes('The decision was recorded.') || document.querySelector('input[type="radio"]') === null;
        if (decided) w.__stop = true;
        if (!w.__stop) {
          const b = [...document.querySelectorAll('button')].find((x) => /^Record decision/.test(x.getAttribute('aria-label') ?? x.textContent ?? ''));
          if (b && b.getAttribute('aria-disabled') !== 'true' && !(b as HTMLButtonElement).disabled) w.__enabled.push(`${Math.round(performance.now())}`);
          requestAnimationFrame(loop);
        }
      };
      loop();
    });
    await page.getByRole('button', { name: 'Reload' }).first().click();
    await expect(page.getByText('The decision was recorded.').first()).toBeVisible({ timeout: 15_000 });
    await expect.poll(async () => mainText(page), { message: 'and the decision is read', timeout: 10_000 }).toMatch(/What was the decision\?\s*Approved/);
    expect((await ws(id)).stage).toBe('decided');
    const enabled = await page.evaluate(() => (window as unknown as { __enabled: string[] }).__enabled);
    note('trouble', 'frames with Record decision enabled before the decided state', enabled);
    expect(enabled, 'Record decision is never enabled before the decided state shows').toEqual([]);
  });

  test('a domain withdraws its sign-off while the page is open and an outcome is chosen: the reason is said and nothing is decided', async ({ page }) => {
    const id = await staged();
    await openGovernance(page, id);
    await outcome(page, 'Approved').check();
    const review = await api<{ version: number }>(`/api/submissions/${id}/domains/security`, 'reviewer-security');
    await api(`/api/submissions/${id}/domains/security/sign-off`, 'reviewer-security', { method: 'DELETE', body: { reason: 'Withdrawn for the check.', expectedVersion: review.version } });
    await recordButton(page).click({ force: true });
    await page.waitForTimeout(1500);
    const text = await mainText(page);
    note('trouble', 'after pressing Record with a sign-off withdrawn', text.slice(-500));
    expect(text, 'says what it waits for').toMatch(/Waiting for Security\./);
    await expect(page.getByRole('link', { name: 'Go to the request page' }).first(), 'with the link').toBeVisible();
    await expect(outcome(page, 'Approved'), 'the choice stays').toBeChecked();
    expect((await ws(id)).stage, 'nothing is decided').not.toBe('decided');
    // the blocked notice has a Reload that keeps the choices; once the domain signs again, Reload makes recording possible
    const blocked = page.getByText('Governance is blocked.').first();
    await expect(blocked).toBeVisible();
    const reload = page.getByRole('button', { name: 'Reload' }).first();
    await expect(reload, 'the blocked notice offers Reload').toBeVisible();
    await reload.click();
    await page.waitForTimeout(1200);
    await expect(outcome(page, 'Approved'), 'Reload keeps the choice').toBeChecked();
    await expect(recordButton(page), 'still blocked while the domain has not signed').toHaveAttribute('aria-disabled', 'true');
    const again = await api<{ version: number }>(`/api/submissions/${id}/domains/security`, 'reviewer-security');
    await api(`/api/submissions/${id}/domains/security/sign-off`, 'reviewer-security', { method: 'POST', body: { comment: 'Signed again.', expectedVersion: again.version } });
    const reload2 = page.getByRole('button', { name: 'Reload' }).first();
    if (await reload2.isVisible()) await reload2.click();
    await page.waitForTimeout(3000);
    const sec = await api<{ status?: string; signedOff?: unknown }>(`/api/submissions/${id}/domains/security`, 'reviewer-security');
    note('trouble', 'security on the server', { status: sec.status, signedOff: sec.signedOff });
    note('trouble', 'the page after the domain signed again and Reload', { reloadVisible: await reload2.isVisible(), text: (await mainText(page)).slice(-600) });
    await expect(recordButton(page), 'after the domain signed again and Reload, recording is possible').not.toHaveAttribute('aria-disabled', 'true', { timeout: 10_000 });
    await expect(outcome(page, 'Approved'), 'and the choice is still there').toBeChecked();
    await recordButton(page).click();
    await expect.poll(async () => (await ws(id)).stage, { timeout: 10_000 }).toBe('decided');
  });

  for (const c of [
    { who: 'ada-park' as const, name: 'another person (the admin)', said: /Someone else recorded a decision/ },
    { who: 'bea-lin' as const, name: 'the same person in another window', said: /The decision was recorded\./ },
  ]) {
    test(`${c.name} records while this page has a choice: after the re-read the page says so, truly`, async ({ page }) => {
      const id = await staged();
      await openGovernance(page, id);
      await outcome(page, 'Deferred').check();
      const other = await page.context().newPage();
      await openGovernance(other, id, c.who);
      await outcome(other, 'Approved').check();
      await recordButton(other).click();
      await expect(other.getByText('Recorded by').first()).toBeVisible({ timeout: 15_000 });
      await page.bringToFront();
      // coming back to the tab: the browser tells the page it is visible and focused again (a headless window gets no such event by itself)
      await page.evaluate(() => {
        document.dispatchEvent(new Event('visibilitychange'));
        window.dispatchEvent(new Event('focus'));
      });
      await page.waitForTimeout(2500);
      await recordButton(page).click({ force: true });
      const said = page.getByText(c.said).first();
      const reload = page.getByRole('button', { name: 'Reload' }).first();
      await expect(reload.or(said), `the page offers a way to see the decision (it says: ${(await mainText(page)).slice(-260)})`).toBeVisible({ timeout: 15_000 });
      // the Reload may go away by itself as the page re-reads: pressing it is optional, the words are not
      if (await reload.isVisible()) await reload.click({ timeout: 3000 }).catch(() => undefined);
      await expect(said).toBeVisible({ timeout: 15_000 });
      const text = await mainText(page);
      note('trouble', `${c.name}: the first page after the re-read`, text.match(/(Someone else|The decision was).{0,160}/)?.[0]);
      if (c.who === 'ada-park') expect(text, 'it does not claim this person recorded it').not.toContain('The decision was recorded.');
      else expect(text, 'it does not say someone else did').not.toContain('Someone else recorded');
      expect(text, 'the decision that was recorded is the one read').toMatch(/What was the decision\?\s*Approved/);
    });
  }

  test('a colleague saves Approved and a date while this page has Declined: after Reload the page says so, truly, at 1366 and 320 wide, and Record sends the choice', async ({ page }) => {
    const id = await staged();
    await openGovernance(page, id);
    await outcome(page, 'Declined').check();
    const v = await versionOf(id);
    await api(`/api/submissions/${id}/answers`, 'ada-park', { method: 'PATCH', body: { viewId: 'governanceDecision', answers: { 'gov.decision': 'approved', 'gov.date': '2026-11-05' }, commit: true, expectedVersion: v } });
    await recordButton(page).click({ force: true });
    await expect(page.getByText('This request changed. Reload to see what is new.').first()).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: 'Reload' }).first().click();
    await expect(page.getByText('Saved since you opened this page: Approved. Your choice is kept, and recording replaces what was saved.')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/Updated to what was saved since you opened this page: .*November 5, 2026/)).toBeVisible();
    await expect(outcome(page, 'Declined')).toBeChecked();
    for (const size of [{ width: 1366, height: 768 }, { width: 320, height: 800 }]) {
      await page.setViewportSize(size);
      const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(sideways, `no sideways scrolling at ${size.width}`).toBeLessThanOrEqual(0);
    }
    await recordButton(page).click();
    await expect.poll(async () => (await ws(id)).stage, { timeout: 15_000 }).toBe('decided');
  });

  test('past midnight with an outcome chosen: the date sent is the date the sentence showed', async ({ page }) => {
    const id = await staged();
    await page.clock.install({ time: new Date(Date.UTC(2026, 11, 25, 23, 59, 0)) /* the test browser runs in UTC (playwright.config.ts) */ });
    await page.clock.resume();
    await openGovernance(page, id);
    const writes: string[] = [];
    page.on('request', (r) => {
      if (r.method() === 'PATCH' && r.url().endsWith('/answers')) writes.push(r.postData() ?? '');
    });
    await outcome(page, 'Approved').check();
    const shownBefore = (await mainText(page)).match(/Records “Approved” by EAC, ([A-Za-z]+ \d+, \d{4})\./)?.[1];
    note('trouble', 'midnight: the sentence before midnight', shownBefore);
    expect(shownBefore, 'the sentence showed the day before midnight').toBe('December 25, 2026');
    await page.clock.setSystemTime(new Date(Date.UTC(2026, 11, 26, 0, 1, 0)));
    await page.evaluate(() => {
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('focus'));
    });
    await page.waitForTimeout(1500);
    const shownAtPress = (await mainText(page)).match(/Records “Approved” by EAC, ([A-Za-z]+ \d+, \d{4})\./)?.[1] ?? '';
    note('trouble', 'midnight: the sentence when pressing', shownAtPress);
    expect(shownAtPress, 'the page never changes the date by itself: still the day it was opened').toBe('December 25, 2026');
    expect(await mainText(page), 'and says so').toContain('December 25, 2026. This page was opened on that day. Change it if the body decided on another day.');
    const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const m = /^([A-Za-z]+) (\d+), (\d{4})$/.exec(shownAtPress);
    expect(m, `the sentence still shows a date (it shows: ${shownAtPress})`).not.toBeNull();
    const iso = `${m![3]}-${String(months.indexOf(m![1]!) + 1).padStart(2, '0')}-${m![2]!.padStart(2, '0')}`;
    await recordButton(page).click();
    await page.waitForTimeout(2000);
    note('trouble', 'midnight: what was sent', writes);
    expect(writes, 'one save was sent').toHaveLength(1);
    expect(JSON.parse(writes[0]!).answers['gov.date'], 'the date sent is the date the sentence showed').toBe(iso);
  });
});
