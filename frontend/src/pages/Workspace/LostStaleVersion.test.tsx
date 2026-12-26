// After a Reload with nothing typed, the form takes a new version only together with the answers of that version: a colleague's answer is shown,
// and typing builds on it, never on the old value (the server would take it, the version being fresh).
import { renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { FakeWorkspaceApi, type FakeRecord } from '../../test/fakeWorkspaceApi.ts';
import { loseNextWrite } from '../../test/lostWrite.ts';
import { renderApp } from '../../test/renderApp.tsx';
import { useSaveAfterDoubt } from '../../hooks/useSaveAfterDoubt.ts';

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

async function loseThenColleagueSaves(user: ReturnType<typeof userEvent.setup>): Promise<FakeRecord> {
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
  fake.externalEdit('r1', { 'fit.value': 'Theirs' });
  await user.click(screen.getByRole('button', { name: 'Reload' }));
  await waitFor(() => expect(screen.queryByText(LOST)).toBeNull());
  return rec;
}

describe('Reload with nothing typed, a colleague changed an answer', () => {
  it('the box shows theirs', async () => {
    const user = userEvent.setup();
    await loseThenColleagueSaves(user);
    await waitFor(() => expect(screen.getByRole('textbox', { name: VALUE })).toHaveValue('Theirs'));
  });

  it('typing builds on theirs, not on the old value', async () => {
    const user = userEvent.setup();
    const rec = await loseThenColleagueSaves(user);
    await waitFor(() => expect(screen.getByRole('textbox', { name: VALUE })).toHaveValue('Theirs'));
    await user.type(screen.getByRole('textbox', { name: VALUE }), ' plus');
    await waitFor(() => expect(rec.answers['fit.value']).toBe('Theirs plus'));
  });
});

describe('the hook: nothing held when the doubt ends', () => {
  const auto = (read: boolean) => ({ hasUnsaved: () => false, retry: vi.fn(), catchUp: vi.fn(() => Promise.resolve(read)), setVersion: vi.fn() });
  it('reads the answers of the new version, and never names a version on its own', async () => {
    const a = auto(true);
    const { rerender } = renderHook(({ doubt }) => useSaveAfterDoubt(doubt, a, 5), { initialProps: { doubt: true } });
    rerender({ doubt: false });
    await waitFor(() => expect(a.catchUp).toHaveBeenCalled());
    expect(a.setVersion).not.toHaveBeenCalled();
  });
  it('the read fails: the form keeps its old version (nothing is set)', async () => {
    const a = auto(false);
    const { rerender } = renderHook(({ doubt }) => useSaveAfterDoubt(doubt, a, 5), { initialProps: { doubt: true } });
    rerender({ doubt: false });
    await waitFor(() => expect(a.catchUp).toHaveBeenCalled());
    expect(a.setVersion).not.toHaveBeenCalled();
  });
});

describe('a typed routing reason when that domain can no longer be chosen after Reload', () => {
  it('a colleague added the domain meanwhile (stage unchanged): the words are shown to copy', async () => {
    const user = userEvent.setup();
    const rows = fake.sampleRows().map((r) => (r.routed === null ? { ...r, routed: false } : r));
    fake.add({ id: 'r1', stage: 'assessment', rows, noConfirmationNeeded: true, confirmation: { state: 'confirmed', reasons: [] } as never });
    renderApp('/submissions/r1/workspace', {});
    await screen.findByRole('heading', { level: 1, name: /INN-2026-/ });
    undos.push(loseNextWrite(false));
    await user.click(await screen.findByRole('button', { name: /Send to domain review/ }));
    await screen.findByText(LOST);
    await user.click(screen.getByRole('button', { name: 'Data' }));
    await user.type(await screen.findByRole('textbox', { name: /Why should Data review it/ }), 'It touches the warehouse.');
    fake.externalRoute('r1', 'data');
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText(LOST)).toBeNull());
    await screen.findByText(/Your words, so that you can copy them/);
    expect((screen.getByRole('textbox', { name: 'Your words' }) as HTMLTextAreaElement).value).toContain('It touches the warehouse.');
  });

  it('routing was closed meanwhile (stage unchanged): the words are shown to copy', async () => {
    const user = userEvent.setup();
    const rows = fake.sampleRows().map((r) => (r.routed === null ? { ...r, routed: false } : r));
    const rec = fake.add({ id: 'r1', stage: 'assessment', rows, noConfirmationNeeded: true, confirmation: { state: 'confirmed', reasons: [] } as never });
    renderApp('/submissions/r1/workspace', {});
    await screen.findByRole('heading', { level: 1, name: /INN-2026-/ });
    undos.push(loseNextWrite(false));
    await user.click(await screen.findByRole('button', { name: /Send to domain review/ }));
    await screen.findByText(LOST);
    await user.click(screen.getByRole('button', { name: 'Data' }));
    await user.type(await screen.findByRole('textbox', { name: /Why should Data review it/ }), 'It touches the warehouse.');
    rec.canChangeRouting = false;
    rec.canAddRouting = false;
    rec.version += 1;
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText(LOST)).toBeNull());
    await screen.findByText(/Your words, so that you can copy them/);
    expect((screen.getByRole('textbox', { name: 'Your words' }) as HTMLTextAreaElement).value).toContain('It touches the warehouse.');
  });
});
