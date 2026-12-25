// When the page is rebuilt (the stage changed under a Reload), the answers typed and not saved come back into the new form: untouched by others they are
// saved, and when a colleague changed the same answer meanwhile the conflict is shown (theirs, mine offered) and nothing is overwritten.
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { FakeWorkspaceApi, type FakeRecord } from '../../test/fakeWorkspaceApi.ts';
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

const routed = () => fake.sampleRows().map((r) => (r.routed === null ? { ...r, routed: false } : r));
const VALUE = /What value does it bring/;
const LOST = 'We could not tell whether it was done.';
type User = ReturnType<typeof userEvent.setup>;

async function start(saved?: string): Promise<FakeRecord> {
  const rec = fake.add({ id: 'r1', stage: 'assessment', rows: routed(), noConfirmationNeeded: true, confirmation: { state: 'confirmed', reasons: [] } as never });
  if (saved !== undefined) rec.answers['fit.value'] = saved;
  renderApp('/submissions/r1/workspace', {});
  await screen.findByRole('heading', { level: 1, name: /INN-2026-/ });
  return rec;
}
/** The page is in doubt (a lost answer), so what is typed next is held; then the request moves to another stage with the same form (a rebuild). */
async function inDoubt(user: User) {
  await user.click(screen.getByRole('button', { name: 'Request more information…' }));
  await user.type(await screen.findByRole('textbox', { name: /Your message to/ }), 'Please explain.');
  undos.push(loseNextWrite(false));
  await user.click(screen.getByRole('button', { name: 'Request more information' }));
  await screen.findByText(LOST);
  await user.click(screen.getByRole('button', { name: 'Cancel' }));
}
const rebuildWith = (rec: FakeRecord, theirs?: string | null) => {
  rec.stage = 'triage';
  rec.version += 1;
  if (theirs === null) delete rec.answers['fit.value'];
  else if (theirs !== undefined) rec.answers['fit.value'] = theirs;
};
const reload = async (user: User) => {
  await user.click(screen.getByRole('button', { name: 'Reload' }));
  await waitFor(() => expect(screen.queryByText(LOST)).toBeNull());
};

describe('a typed answer comes back after a rebuild', () => {
  it('nobody else touched it: it is back in the box and is saved', async () => {
    const user = userEvent.setup();
    const rec = await start();
    await inDoubt(user);
    await user.type(await screen.findByRole('textbox', { name: VALUE }), 'Saves nurse time.');
    rebuildWith(rec);
    await reload(user);
    expect(await screen.findByRole('textbox', { name: VALUE })).toHaveValue('Saves nurse time.');
    await waitFor(() => expect(rec.answers['fit.value']).toBe('Saves nurse time.'));
  });

  it('a colleague changed the same answer meanwhile: theirs is not overwritten, and both are shown', async () => {
    const user = userEvent.setup();
    const rec = await start();
    await inDoubt(user);
    await user.type(await screen.findByRole('textbox', { name: VALUE }), 'Saves nurse time.');
    rebuildWith(rec, 'Theirs.');
    await reload(user);
    await new Promise((r) => setTimeout(r, 500));
    expect(rec.answers['fit.value']).toBe('Theirs.');
    expect(document.body.textContent).toContain('Theirs.');
    expect(document.body.textContent).toContain('Saves nurse time.');
  });

  it('a typed CLEAR, untouched by others, is saved after the rebuild', async () => {
    const user = userEvent.setup();
    const rec = await start('Old value.');
    await inDoubt(user);
    await user.clear(await screen.findByRole('textbox', { name: VALUE }));
    rebuildWith(rec);
    await reload(user);
    await waitFor(() => expect(rec.answers['fit.value']).toBeUndefined());
  });

  it('a typed CLEAR when a colleague changed that answer: not cleared silently, theirs is shown', async () => {
    const user = userEvent.setup();
    const rec = await start('Old value.');
    await inDoubt(user);
    await user.clear(await screen.findByRole('textbox', { name: VALUE }));
    rebuildWith(rec, 'Theirs.');
    await reload(user);
    await new Promise((r) => setTimeout(r, 500));
    expect(rec.answers['fit.value']).toBe('Theirs.');
    expect(document.body.textContent).toContain('Theirs.');
  });
});

describe('a typed answer after "This request changed" and Reload', () => {
  const changedMeanwhile = async (user: User, theirs?: string) => {
    const rec = await start();
    await user.click(screen.getByRole('button', { name: 'Request more information…' }));
    await user.type(await screen.findByRole('textbox', { name: /Your message to/ }), 'Please explain.');
    fake.externalEdit('r1', theirs === undefined ? {} : { 'fit.value': theirs });
    await user.click(screen.getByRole('button', { name: 'Request more information' }));
    await waitFor(() => expect(document.body.textContent).toContain('This request changed'), { timeout: 5000 });
    // The answer is typed after that, and cannot be saved before the page is read again.
    fake.failAnswerSave = true;
    await user.type(await screen.findByRole('textbox', { name: VALUE }), 'Saves nurse time.');
    fake.failAnswerSave = false;
    await user.click(screen.getAllByRole('button', { name: 'Reload' })[0]!);
    return rec;
  };

  it('nobody touched that answer: it is back and is saved', async () => {
    const user = userEvent.setup();
    const rec = await changedMeanwhile(user);
    await waitFor(() => expect(rec.answers['fit.value']).toBe('Saves nurse time.'));
  });

  it('a colleague changed that answer: theirs is not overwritten', async () => {
    const user = userEvent.setup();
    const rec = await changedMeanwhile(user, 'Theirs.');
    await waitFor(() => expect(document.body.textContent).toContain('Saves nurse time.'), { timeout: 5000 });
    expect(rec.answers['fit.value']).toBe('Theirs.');
  });
});
