// A step pressed while the browser is offline is not held by the query library to be sent later by itself: it says at once that nothing was
// sent, starts no doubt, and sends nothing when the connection comes back. A write that is sent and whose answer is lost is the other case
// ("We could not tell whether it was done.", tested with the lost-write tests).
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { onlineManager } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { FakeWorkspaceApi } from '../../test/fakeWorkspaceApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

let fake: FakeWorkspaceApi;
beforeEach(() => {
  fake = new FakeWorkspaceApi();
  fake.install();
  usePersonaStore.setState({ personaId: 'bea-lin' });
});
afterEach(() => {
  act(() => onlineManager.setOnline(true));
  fake.uninstall();
  usePersonaStore.setState({ personaId: null });
});

const OFFLINE = 'You are offline, so nothing was sent.';

describe('a step while the browser is offline', () => {
  it('says at once that nothing was sent, starts no doubt, and sends nothing when the connection returns', async () => {
    const user = userEvent.setup();
    const rows = fake.sampleRows().map((r) => (r.routed === null ? { ...r, routed: false } : r));
    fake.add({ id: 'r1', stage: 'assessment', rows, noConfirmationNeeded: true, confirmation: { state: 'confirmed', reasons: [] } as never });
    renderApp('/submissions/r1/workspace', {});
    await screen.findByRole('heading', { level: 1, name: /INN-2026-/ });
    act(() => onlineManager.setOnline(false));
    await user.click(await screen.findByRole('button', { name: /Send to domain review/ }));
    expect(await screen.findByText(OFFLINE)).toBeInTheDocument();
    expect(screen.queryByText(/We could not tell whether it was done/)).toBeNull();
    expect(screen.queryByText(/Sending/)).toBeNull();
    act(() => onlineManager.setOnline(true));
    await new Promise((r) => setTimeout(r, 400));
    expect(fake.writes()).toHaveLength(0);
    // The page is not in doubt: the step can be pressed again and goes through.
    await user.click(screen.getByRole('button', { name: /Send to domain review/ }));
    await waitFor(() => expect(fake.writes()).toHaveLength(1));
  });

  it('with an answer still unsaved it does not wait for autosave: it says at once that nothing was sent', async () => {
    const user = userEvent.setup();
    const rows = fake.sampleRows().map((r) => (r.routed === null ? { ...r, routed: false } : r));
    fake.add({ id: 'r1', stage: 'assessment', rows, noConfirmationNeeded: true, confirmation: { state: 'confirmed', reasons: [] } as never });
    renderApp('/submissions/r1/workspace', {});
    await screen.findByRole('heading', { level: 1, name: /INN-2026-/ });
    act(() => onlineManager.setOnline(false));
    fake.failAnswerSave = true;
    await user.type(await screen.findByRole('textbox', { name: /What value does it bring/ }), 'Saves nurse time.');
    await user.click(await screen.findByRole('button', { name: /Send to domain review/ }));
    expect(await screen.findByText(OFFLINE, {}, { timeout: 3000 })).toBeInTheDocument();
    act(() => onlineManager.setOnline(true));
    fake.failAnswerSave = false;
    await new Promise((r) => setTimeout(r, 400));
    expect(fake.writes().some((w) => /transitions/.test(w.path))).toBe(false);
  });
});
