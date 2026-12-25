// ARCH-all-screens S19, screen 3, checks a and b: each of the four outcomes is recorded and read by the requester; with nothing chosen the button
// is unavailable and says why; a double click sends once. Words and helpers: support/governance.ts.
import { expect, test } from '@playwright/test';
import { freshServer, hooks, note, ws } from './support/coordinator.ts';
import { G, chosenOutcomes, mainText, openGovernance, outcome, recordButton, requesterReads, saves, staged, steps, todayWords, watchWrites } from './support/governance.ts';

hooks('governance-record');

test.describe('check a: each outcome is recorded once and read by the requester', () => {
  test.beforeAll(freshServer);
  for (const label of G.outcomes) {
    test(`${label}`, async ({ page }) => {
      const id = await staged();
      await openGovernance(page, id);
      const writes = watchWrites(page, id);
      await outcome(page, label).check();
      const today = await todayWords(page);
      // the body is the one the coordinator sent it with: EAC
      await expect(page.getByRole('radio', { name: 'EAC', exact: true })).toBeChecked();
      const want = G.sentence(label, 'EAC', today); // `Records “Approved” by EAC, December 23, 2026.`
      await expect(page.getByText(want, { exact: false }).first(), 'the sentence before pressing names the outcome, the body and the date').toBeVisible();
      note('a', `${label}: sentence`, (await mainText(page)).match(/Records “.*?”.*?\./)?.[0]);
      await recordButton(page).click();
      await expect(page.getByText('Recorded by').first()).toBeVisible({ timeout: 15_000 });
      await page.waitForTimeout(500);
      note('a', `${label}: writes`, writes.map((w) => `${w.method} ${w.path} ${w.body.slice(0, 160)}`));
      expect(saves(writes), 'exactly one save').toHaveLength(1);
      expect(steps(writes, 'recordDecision'), 'exactly one decision step').toHaveLength(1);
      expect(writes, 'and nothing else is written').toHaveLength(2);
      expect((await ws(id)).stage).toBe('decided');
      const text = await mainText(page);
      expect(text, 'the page reads the outcome back').toMatch(new RegExp(`What was the decision\\?\\s*${label}`));
      const read = await requesterReads(page, id);
      note('a', `${label}: the requester reads`, read.match(/The decision.{0,200}/)?.[0]);
      expect(read, 'the requester reads the same outcome').toMatch(new RegExp(`What was the decision\\?\\s*${label}`));
      expect(read, 'and the same body').toMatch(/Which governance body decided\?\s*EAC/);
    });
  }
});

test.describe('check b: nothing is chosen for the coordinator', () => {
  test.beforeAll(freshServer);
  test('no outcome is chosen on opening; the button is unavailable and says why; pressing sends nothing', async ({ page }) => {
    const id = await staged();
    await openGovernance(page, id);
    const writes = watchWrites(page, id);
    expect(await chosenOutcomes(page), 'no outcome is on').toEqual([]);
    await expect(recordButton(page)).toHaveAttribute('aria-disabled', 'true');
    await expect(page.getByText(G.chooseFirst).first()).toBeVisible();
    await recordButton(page).click({ force: true });
    await page.waitForTimeout(1200);
    note('b', 'writes after pressing with nothing chosen', writes);
    expect(writes, 'nothing is sent').toEqual([]);
    expect((await ws(id)).stage).toBe('governance');
  });
  test('a double click on "Record decision" sends one save and one step', async ({ page }) => {
    const id = await staged();
    await openGovernance(page, id);
    const writes = watchWrites(page, id);
    await outcome(page, 'Approved').check();
    await recordButton(page).dblclick({ noWaitAfter: true });
    await expect(page.getByText('Recorded by').first()).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(800);
    note('b', 'writes after a double click', writes.map((w) => `${w.method} ${w.path}`));
    expect(saves(writes)).toHaveLength(1);
    expect(steps(writes, 'recordDecision')).toHaveLength(1);
  });
});
