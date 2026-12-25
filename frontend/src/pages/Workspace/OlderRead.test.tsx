// A read that started before a save and arrives after it is older than the form: its answers are never applied (the box would go back to the
// old text and the next typing would overwrite the saved one on the server).
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { api } from '../../services/api.ts';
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

const VALUE = /What value does it bring/;
const LOST = 'We could not tell whether it was done.';

/** From the second read of the answers on, the reply is taken at once (the old snapshot) but handed over only when `release` is called. */
function holdLaterReads(): { release: () => void; undo: () => void } {
  const inner = api.defaults.adapter as (c: never) => Promise<unknown>;
  let seen = 0;
  let open!: () => void;
  const gate = new Promise<void>((r) => (open = r));
  api.defaults.adapter = (async (c: { method?: string; url?: string }) => {
    if ((c.method ?? 'get').toLowerCase() === 'get' && /\/submissions\/r1$/.test(c.url ?? '') && ++seen >= 2) {
      const snapshot = await inner(c as never);
      await gate;
      return snapshot;
    }
    return inner(c as never);
  }) as never;
  return {
    release: open,
    undo: () => {
      api.defaults.adapter = inner as never;
    },
  };
}

describe('the read that arrives after the save', () => {
  it('is not applied: the box keeps the saved text, and later typing builds on it', async () => {
    const user = userEvent.setup();
    const rows = fake.sampleRows().map((r) => (r.routed === null ? { ...r, routed: false } : r));
    const rec = fake.add({ id: 'r1', stage: 'assessment', rows, noConfirmationNeeded: true, confirmation: { state: 'confirmed', reasons: [] } as never });
    rec.answers['fit.value'] = 'Old';
    renderApp('/submissions/r1/workspace', {});
    await screen.findByRole('heading', { level: 1, name: /INN-2026-/ });
    await user.click(screen.getByRole('button', { name: 'Request more information…' }));
    await user.type(await screen.findByRole('textbox', { name: /Your message to/ }), 'Please explain.');
    undos.push(loseNextWrite(false));
    await user.click(screen.getByRole('button', { name: 'Request more information' }));
    await screen.findByText(LOST);
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    const held = holdLaterReads();
    undos.push(held.undo);
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText(LOST)).toBeNull());
    // The catch-up read is open: the person types, and autosave saves it.
    const box = await screen.findByRole('textbox', { name: VALUE });
    await user.type(box, ' plus');
    await waitFor(() => expect(rec.answers['fit.value']).toBe('Old plus'));
    held.release();
    await new Promise((r) => setTimeout(r, 400));
    expect(screen.getByRole('textbox', { name: VALUE })).toHaveValue('Old plus');
    await user.type(screen.getByRole('textbox', { name: VALUE }), ' more');
    await waitFor(() => expect(rec.answers['fit.value']).toBe('Old plus more'));
  });
});
