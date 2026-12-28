/**
 * Test support: a page opened again from the cache while the connection is down (the reads are paused, so the cached copy is drawn), and then the
 * connection returns and the paused reads start (slow, or failing). What the person typed meanwhile must stay.
 */
import { onlineManager } from '@tanstack/react-query';
import { act, waitFor } from '@testing-library/react';
import { afterEach } from 'vitest';
import type { RenderedApp } from './renderApp.tsx';
import { failGets, slowGets } from './rereads.ts';

const undo: Array<() => void> = [];
afterEach(() => {
  onlineManager.setOnline(true);
  while (undo.length > 0) undo.pop()?.();
});

export type ReadKind = 'review' | 'request' | 'both' | 'fails';
/** The GET paths of the page's reads: the review (the workspace view on the coordinator's page) and the request. */
export const READ_PATHS = { review: /\/submissions\/r1\/(domains\/[a-z]+|workspace)$/, request: /\/submissions\/r1$/ } as const;

/** Leaves the page by the app (the copies stay cached), goes offline, and comes back by the app. Returns `reconnect`, which brings the connection back. */
export async function comeBackOffline(
  app: RenderedApp,
  away: string,
  back: string,
  left: () => void,
  kind: ReadKind,
  beforeBack: () => void = () => undefined,
): Promise<() => Promise<void>> {
  await act(() => app.router.navigate(away));
  await waitFor(left);
  onlineManager.setOnline(false);
  beforeBack(); // a colleague's change while offline
  if (kind === 'review' || kind === 'both') undo.push(slowGets(READ_PATHS.review, 400));
  if (kind === 'request' || kind === 'both') undo.push(slowGets(READ_PATHS.request, 400));
  if (kind === 'fails') undo.push(failGets(/\/submissions\/r1(\/domains\/[a-z]+|\/workspace)?$/));
  await act(() => app.router.navigate(back));
  return async () => {
    await act(async () => onlineManager.setOnline(true));
  };
}
/** Lets reads work again (after a failed one). */
export const readsWork = (): void => void undo.pop()?.();
