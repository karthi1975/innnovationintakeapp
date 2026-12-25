// The coordinator page: a read that BEGAN before a write was lost does not end the doubt. Two writes are in flight, the first answer is lost,
// Reload is pressed and its read is slow, then the second answer is lost too: when the old read arrives the page is still in doubt (writes are held),
// and a Reload now reads again at once.
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { api } from '../../services/api.ts';
import { currentWriteGate } from '../../services/writeGate.ts';
import { FakeWorkspaceApi } from '../../test/fakeWorkspaceApi.ts';
import { loseNextWrite } from '../../test/lostWrite.ts';
import { renderApp } from '../../test/renderApp.tsx';

let fake: FakeWorkspaceApi;
const undos: Array<() => void> = [];
beforeEach(() => {
  fake = new FakeWorkspaceApi();
  fake.install();
  usePersonaStore.setState({ personaId: 'bea-lin' });
});
afterEach(() => {
  while (undos.length > 0) undos.pop()?.();
  fake.uninstall();
  usePersonaStore.setState({ personaId: null });
});

const LOST = 'We could not tell whether it was done.';

function slowReads(): { release: () => void } {
  const inner = api.defaults.adapter as (c: never) => Promise<unknown>;
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  api.defaults.adapter = (async (c: { method?: string; url?: string }) => {
    if ((c.method ?? 'get').toLowerCase() === 'get' && /\/submissions\/r1$/.test(c.url ?? '')) {
      const snapshot = await inner(c as never);
      await gate;
      return snapshot;
    }
    return inner(c as never);
  }) as never;
  undos.push(() => {
    api.defaults.adapter = inner as never;
  });
  return { release };
}

describe('coordinator page: a read under way when another write is lost', () => {
  it('the old read arrives: still in doubt, writes are held; Reload then settles it', async () => {
    const user = userEvent.setup();
    const rows = fake.sampleRows().map((r) => (r.routed === null ? { ...r, routed: false } : r));
    fake.add({ id: 'r1', stage: 'assessment', rows, noConfirmationNeeded: true, confirmation: { state: 'confirmed', reasons: [] } as never });
    renderApp('/submissions/r1/workspace', {});
    await screen.findByRole('heading', { level: 1, name: /INN-2026-/ });
    undos.push(loseNextWrite(false));
    await user.click(await screen.findByRole('button', { name: /Send to domain review/ }));
    await screen.findByText(LOST);
    const slow = slowReads();
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    act(() => currentWriteGate()?.lost()); // the second write in flight loses its answer, after the read began
    await act(async () => {
      slow.release();
      await new Promise((r) => setTimeout(r, 400));
    });
    const sent = fake.writes().length;
    await user.click(screen.getByRole('button', { name: /Send to domain review/ }));
    expect(fake.writes(), 'still in doubt: nothing leaves').toHaveLength(sent);
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText(LOST)).toBeNull());
    await user.click(screen.getByRole('button', { name: /Send to domain review/ }));
    await waitFor(() => expect(fake.writes().length).toBeGreaterThan(sent));
  });
});
