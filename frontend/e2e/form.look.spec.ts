// ARCH-all-screens S30, pictures and the measure: the form (every part, blocked with gaps), the check page (nothing routed, four domains, an answer open
// in place, what is missing, one domain left in the open) and the receipt of a request, each at 1440 and at 390: no axe failure, no sideways scroll,
// at most one red button, nothing cut off. Pictures: FORM_PICTURES (default frontend/e2e/.artifacts). The reply and its receipt are in reply.look.spec.ts.
import { expect, test, type Page } from '@playwright/test';
import { asRequester, DESK, freshServer, hooks, make, note, shapeOf, squareOne } from './support/requester.ts';
import { PARTS, PICTURES, routedDraft } from './support/form.ts';

hooks('form-look');
const PHONE = [390, 844] as const;
let answered = '';
test.beforeAll(async () => {
  await freshServer();
  answered = await make('Whiteboards on every ward corridor', true);
});

/** The page as it is, at both widths: measured and photographed. */
async function both(page: Page, name: string): Promise<void> {
  for (const [w, h] of [DESK, PHONE]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(250);
    const s = await shapeOf(page);
    note(`look-${name}-${w}`, 'shape', s);
    expect(squareOne(s), `${name} at ${w}`).toEqual([]);
    await page.screenshot({ path: `${PICTURES}form-${name}-${w}.png`, fullPage: true });
  }
  await page.setViewportSize({ width: DESK[0], height: DESK[1] });
}

test('every part of a request that is answered, and part 1 of a new one with nothing typed', async ({ page }) => {
  for (const [i, part] of PARTS.entries()) {
    await asRequester(page, `/submissions/${answered}/edit?step=${i + 1}`, DESK);
    await expect(page.getByRole('heading', { level: 1, name: part })).toBeVisible();
    await expect(page.getByText(`Part ${i + 1} of 5`).first()).toBeVisible();
    await both(page, `part${i + 1}`);
  }
  // a new request: Home, then the button
  await asRequester(page, '/home', DESK, 'noor-haddad');
  await page.getByRole('button', { name: 'Start an IT request' }).click();
  await expect(page.getByRole('heading', { level: 1, name: PARTS[0] })).toBeVisible({ timeout: 15_000 });
  await both(page, 'part1-new');
  // Continue with nothing typed: how many still need an answer, said once at the top and at each question
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText(/\d questions? still needs? an answer\./).first()).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: PARTS[0] })).toBeVisible();
  await both(page, 'part1-gaps');
});

test('the check page: nothing routed, four domains, an answer open in place, and a request with answers missing', async ({ page }) => {
  await asRequester(page, `/submissions/${answered}/review`, DESK);
  await expect(page.getByRole('heading', { level: 1, name: 'Check and send' })).toBeVisible();
  await both(page, 'check-none');
  const routed = await make('Routed to four domains', true);
  await asRequester(page, `/submissions/${routed}/review`, DESK);
  await routedDraft(page, routed);
  await both(page, 'check-four');
  await page.getByRole('button', { name: /^Artificial intelligence: Yes\. Change it$/ }).click();
  await page.getByRole('radiogroup', { name: /artificial intelligence/ }).getByRole('radio', { name: 'No' }).check();
  await expect(page.getByText(/No longer/).first()).toBeVisible();
  await both(page, 'check-open');
  await page.getByRole('button', { name: 'Done' }).click();
  await both(page, 'check-changed');
  // a new request taken straight to the check page: everything is missing, and Send waits
  await asRequester(page, '/home', DESK, 'sam-ortiz');
  await page.getByRole('button', { name: 'Start an IT request' }).click();
  await expect(page.getByRole('heading', { level: 1, name: PARTS[0] })).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: /^Check and send/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Check and send' })).toBeVisible();
  await expect(page.getByText('First, answer what is missing.')).toBeVisible();
  await both(page, 'check-missing');
});

test('the receipt of a request that was sent', async ({ page }) => {
  const id = await make('Sent from the check page', true);
  await asRequester(page, `/submissions/${id}/review`, DESK);
  await page.getByRole('button', { name: /^Send to / }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Your request was sent' })).toBeVisible({ timeout: 15_000 });
  await both(page, 'sent');
});
