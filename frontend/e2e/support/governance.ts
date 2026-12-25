// Shared by the governance page checks (governance*.spec.ts): the words the page says (one place), requests made ready for the decision, what
// was sent to the server, and what a requester reads. Nothing here asserts anything about the page. Server and clock: support/coordinator.ts.
import { expect, type Locator, type Page } from '@playwright/test';
import { SIZES, post, signIn, ws } from './coordinator.ts';
import { CONTROL, type Who } from './queues.ts';

export { SIZES };

export const G = {
  outcomes: ['Approved', 'Declined', 'Deferred', 'Needs further investigation'] as const,
  chooseFirst: 'Choose what was decided.',
  recordButton: /^Record decision/,
  reopen: /^Reopen…/,
  reopenConfirm: /^Reopen$/,
  goToDecision: 'Go to the decision',
  sendToGovernance: /Send to governance/,
  warnStay: /^Stay/i,
  sentence: (outcome: string, body: string, date: string): string => `Records “${outcome}” by ${body}, ${date}.`,
};

/** A request every IT domain has signed off and that is with governance (`decided`: already decided). Made by the scripted server. */
export async function staged(to: 'governance' | 'decided' = 'governance'): Promise<string> {
  const res = await fetch(`${CONTROL}/staged?to=${to}`);
  if (!res.ok) throw new Error(`the control port could not make a request for ${to}: ${await res.text()}`);
  return ((await res.json()) as string[])[0]!;
}
/** A decided request, reopened by the admin, sent to the domains again (they stay signed off): with the coordinator, all signed off. */
export async function reopenedToDomains(): Promise<string> {
  const id = await staged('decided');
  await post(`/api/submissions/${id}/transitions`, 'ada-park', { transitionId: 'reopen', reason: 'Reopened for the check.', expectedVersion: (await ws(id)).version });
  await post(`/api/submissions/${id}/transitions`, 'bea-lin', { transitionId: 'sendToDomains', expectedVersion: (await ws(id)).version });
  return id;
}
/** The same, sent on to governance again (as the coordinator does it): the second time round. */
export async function backInGovernance(): Promise<string> {
  const id = await reopenedToDomains();
  await post(`/api/submissions/${id}/transitions`, 'bea-lin', { transitionId: 'toGovernance', governanceBodyId: 'eac', expectedVersion: (await ws(id)).version });
  return id;
}

export async function openGovernance(page: Page, id: string, who: Who = 'bea-lin', size: readonly [number, number] = SIZES.laptop): Promise<void> {
  await page.setViewportSize({ width: size[0], height: size[1] });
  await signIn(page, who);
  await page.goto(`/submissions/${id}/governance`);
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  await expect(page.getByText('What was the decision?').or(page.getByText('Recorded by')).first()).toBeVisible({ timeout: 15_000 });
}

export const recordButton = (page: Page): Locator => page.getByRole('button', { name: G.recordButton });
export const outcome = (page: Page, label: string): Locator => page.getByRole('radio', { name: label, exact: true });
/** Which outcome radios are on (none when nothing was chosen). */
export const chosenOutcomes = (page: Page): Promise<string[]> =>
  page.evaluate((labels: string[]) => {
    const names = [...document.querySelectorAll<HTMLInputElement>('input[type="radio"]')].filter((r) => r.checked).map((r) => (r.labels?.[0]?.textContent ?? '').trim());
    return names.filter((n) => labels.includes(n));
  }, [...G.outcomes]);

export interface Write {
  method: string;
  path: string;
  body: string;
}
/** Every write the page sends, with the request's id replaced by ":id". */
export function watchWrites(page: Page, id: string): Write[] {
  const writes: Write[] = [];
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (r.method() !== 'GET' && url.pathname.startsWith('/api/')) writes.push({ method: r.method(), path: url.pathname.replace(id, ':id'), body: r.postData() ?? '' });
  });
  return writes;
}
export const saves = (w: Write[]): Write[] => w.filter((x) => x.method === 'PATCH' && x.path.endsWith('/answers'));
export const steps = (w: Write[], transitionId: string): Write[] => w.filter((x) => x.method === 'POST' && x.path.endsWith('/transitions') && x.body.includes(`"${transitionId}"`));

/** Today as the page says it (the person's own zone, en-US everywhere): "December 25, 2026". */
export const todayWords = (page: Page): Promise<string> => page.evaluate(() => new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date()));
export const mainText = async (page: Page): Promise<string> => (await page.locator('main').innerText()).replace(/\s+/g, ' ');

/** What a requester reads: opens the request as its sender and answers the text of the page. */
export async function requesterReads(page: Page, id: string): Promise<string> {
  const other = await page.context().newPage();
  try {
    await signIn(other, 'jamie-doe');
    await other.goto(`/submissions/${id}`);
    // the request page (S23) says the decision in its one line ("Approved by EAC on December 25."), not in a form of questions
    await expect(other.getByText(/ by EAC on /).first()).toBeVisible({ timeout: 15_000 });
    return await mainText(other);
  } finally {
    await other.close();
  }
}
