// A lost answer, then Reload, on the coordinator page: what the person typed elsewhere on the page is never dropped. The page is not rebuilt by
// the Reload (so nothing typed is destroyed); a step that was taken and changed the stage rebuilds it, and then the typed answer is shown to copy.
import { act, screen, waitFor, within } from '@testing-library/react';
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
let router: ReturnType<typeof renderApp>['router'];
const start = async (): Promise<FakeRecord> => {
  const rec = fake.add({ id: 'r1', stage: 'assessment', rows: routed(), noConfirmationNeeded: true, confirmation: { state: 'confirmed', reasons: [] } as never });
  router = renderApp('/submissions/r1/workspace', {}).router;
  await screen.findByRole('heading', { level: 1, name: /INN-2026-/ });
  return rec;
};
const VALUE = /What value does it bring/;
const LOST = 'We could not tell whether it was done.';

/** Loses the answer of "Request more information", cancels it, and types an answer in the stage's form. */
async function loseThenType(user: ReturnType<typeof userEvent.setup>, applyFirst: boolean) {
  await user.click(screen.getByRole('button', { name: 'Request more information…' }));
  await user.type(await screen.findByRole('textbox', { name: /Your message to/ }), 'Please explain.');
  undos.push(loseNextWrite(applyFirst));
  await user.click(screen.getByRole('button', { name: 'Request more information' }));
  await screen.findByText(LOST);
  await user.click(screen.getByRole('button', { name: 'Cancel' }));
  await user.type(await screen.findByRole('textbox', { name: VALUE }), 'Saves nurse time.');
}
const savedValue = (rec: FakeRecord) => rec.answers['fit.value'];

describe('Reload after a lost answer keeps what was typed in the stage form', () => {
  it('the step was not taken: the typed answer is back in the box and is saved by itself', async () => {
    const user = userEvent.setup();
    const rec = await start();
    await loseThenType(user, false);
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText(/An earlier step may have been done|Reload first/)).toBeNull());
    expect(screen.getByRole('textbox', { name: VALUE })).toHaveValue('Saves nurse time.');
    await waitFor(() => expect(savedValue(rec)).toBe('Saves nurse time.'));
  });

  it('the step was taken, so the form is gone: the words are shown to copy, never dropped', async () => {
    const user = userEvent.setup();
    await start();
    await loseThenType(user, true);
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    expect(await screen.findByText(/Your words, so that you can copy them/)).toBeInTheDocument();
    expect((screen.getByRole('textbox', { name: 'Your words' }) as HTMLTextAreaElement).value).toContain('Saves nurse time.');
    expect(screen.queryByRole('textbox', { name: VALUE })).toBeNull();
  });

  it('somebody else changed the same answer meanwhile: no silent overwrite, the typed words are kept', async () => {
    const user = userEvent.setup();
    const rec = await start();
    await loseThenType(user, false);
    rec.answers['fit.value'] = 'Theirs.';
    rec.version += 1;
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText(/Reload first/)).toBeNull());
    await new Promise((r) => setTimeout(r, 400));
    expect(savedValue(rec)).toBe('Theirs.');
    expect(document.body.textContent).toContain('Saves nurse time.');
    void within;
  });
});

describe('"Keep No" (dismissing a kept check) changes the version, so a lost answer is a doubt', () => {
  const kept = {
    questionId: 'fit.data',
    questionLabel: 'Will it use non-public data in a new way?',
    answerLabel: 'No',
    phrase: 'patient',
    domains: [{ id: 'data', label: 'Data' }],
  };
  const withKept = async () => {
    fake.add({ id: 'r1', stage: 'assessment', rows: routed(), confirmation: { state: 'confirmed', reasons: [] } as never, keptChecks: [kept] as never });
    renderApp('/submissions/r1/workspace', {});
    await screen.findByRole('heading', { level: 1, name: /INN-2026-/ });
  };

  it.each([
    ['taken', true],
    ['not taken', false],
  ])('lost and %s: it says it could not tell, Reload settles it, and the next step does not say someone else changed it', async (_name, taken) => {
    const user = userEvent.setup();
    await withKept();
    undos.push(loseNextWrite(taken));
    await user.click(screen.getByRole('button', { name: 'Keep No' }));
    expect(await screen.findAllByText(LOST)).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Keep No' })).toHaveAttribute('aria-disabled', 'true');
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText(LOST)).toBeNull());
    if (!taken) await user.click(await screen.findByRole('button', { name: 'Keep No' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Keep No' })).toBeNull());
    await user.click(screen.getByRole('button', { name: 'Request more information…' }));
    await user.type(await screen.findByRole('textbox', { name: /Your message to/ }), 'Which unit?');
    await user.click(screen.getByRole('button', { name: 'Request more information' }));
    await waitFor(() => expect(fake.writes().some((c) => /transitions/.test(c.path))).toBe(true));
    expect(screen.queryByText(/This request changed|Someone else changed/)).toBeNull();
  });
});

describe('a held answer is warned about when the person leaves the page', () => {
  it('in doubt, with an answer typed and held back: leaving asks, Stay keeps the words, and the answer is saved after Reload', async () => {
    const user = userEvent.setup();
    const rec = await start();
    await loseThenType(user, false);
    await act(async () => void router.navigate('/'));
    const ask = await screen.findByRole('alertdialog', { name: 'Leave and lose your answer?' });
    await user.click(within(ask).getByRole('button', { name: 'Stay' }));
    expect(router.state.location.pathname).toBe('/submissions/r1/workspace');
    expect(screen.getByRole('textbox', { name: VALUE })).toHaveValue('Saves nurse time.');
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(savedValue(rec)).toBe('Saves nurse time.'));
  });
});
