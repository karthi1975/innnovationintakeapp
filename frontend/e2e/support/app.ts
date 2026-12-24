import type { Page } from '@playwright/test';

/** The one thing the mock sign-in keeps in the browser: the chosen person (frontend/src/platform/mock/personaStore.ts). */
const PERSONA_KEY = 'intake.mock.personaId';
export const API = 'http://127.0.0.1:3101';

export type Persona = 'sam-ortiz' | 'jamie-doe' | 'bea-lin' | 'reviewer-security' | 'ada-park';

interface Item {
  id: string;
  title: string;
  stage: { id: string };
}

async function get<T>(as: Persona, path: string): Promise<T> {
  const res = await fetch(`${API}${path}`, { headers: { 'X-Local-Persona': as } });
  if (!res.ok) throw new Error(`GET ${path} as ${as} answered ${res.status}`);
  return (await res.json()) as T;
}

/** The sample requests the screens need, found by what they are, not by their ids (which change on every start). */
export async function findSamples(): Promise<{ domainReviewId: string; governanceId: string; draftId: string; submittedId: string }> {
  const mine = await get<{ items: Item[] }>('sam-ortiz', '/api/submissions');
  const first = (stage: string): string => {
    const hit = mine.items.find((i) => i.stage.id === stage);
    if (!hit) throw new Error(`the sample data has no request of Sam Ortiz at stage "${stage}"`);
    return hit.id;
  };
  const queue = await get<{ items: Item[] }>('reviewer-security', '/api/queues/innovation/domains/security');
  const inQueue = queue.items[0];
  if (!inQueue) throw new Error('the Security queue of the sample data is empty');
  return { domainReviewId: inQueue.id, governanceId: first('governance'), draftId: first('draft'), submittedId: first('triage') };
}

/** Signs in as one made-up person for the page's whole life, before any page script runs. */
export async function signInAs(page: Page, persona: Persona): Promise<void> {
  await page.addInitScript(([key, id]) => sessionStorage.setItem(key as string, id as string), [PERSONA_KEY, persona]);
}

/** Waits until the page has drawn its content: network quiet, no busy indicator, fonts loaded, then a short settle. */
export async function settle(page: Page): Promise<void> {
  await page.waitForLoadState('networkidle');
  await page.locator('[role="progressbar"], [aria-busy="true"]').first().waitFor({ state: 'hidden', timeout: 15_000 }).catch(() => undefined);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
}
