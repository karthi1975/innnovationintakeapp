// A lost answer puts the PAGE in doubt, not one step: until a Reload has read the page again, no step of it writes. Closing and opening a box
// does not end it, a read that fails keeps it (and says so each time), and Reload pressed twice reads once.
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { failGets } from '../../test/rereads.ts';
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

const routed = () => fake.sampleRows().map((r) => (r.routed === null ? { ...r, routed: false } : r));
const start = async () => {
  fake.add({ id: 'r1', stage: 'assessment', rows: routed(), noConfirmationNeeded: true, confirmation: { state: 'confirmed', reasons: [] } as never });
  renderApp('/submissions/r1/workspace', {});
  await screen.findByRole('heading', { level: 1, name: /INN-2026-/ });
};
const WRONG = /Someone else changed|This request changed|It was not done\./;

describe('the doubt belongs to the page', () => {
  it('a step without a box: after a lost answer a second press sends nothing and does not say someone else changed it', async () => {
    const user = userEvent.setup();
    await start();
    undos.push(loseNextWrite(true));
    await user.click(await screen.findByRole('button', { name: /Send to domain review/ }));
    expect(await screen.findByText('We could not tell whether it was done.')).toBeInTheDocument();
    const sent = fake.writes().length;
    await user.click(screen.getByRole('button', { name: /Send to domain review/ }));
    expect(fake.writes()).toHaveLength(sent);
    expect(screen.queryByText(WRONG)).toBeNull();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
  });

  it('a step with a box: lost, Cancel, open again: still blocked with "Reload first.", never "It was not done."', async () => {
    const user = userEvent.setup();
    await start();
    await user.click(screen.getByRole('button', { name: 'Request more information…' }));
    await user.type(await screen.findByRole('textbox', { name: /Your message to/ }), 'Please explain.');
    undos.push(loseNextWrite(true));
    await user.click(screen.getByRole('button', { name: 'Request more information' }));
    await screen.findByText('We could not tell whether it was done.');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await user.click(await screen.findByRole('button', { name: 'Request more information…' }));
    await user.type(await screen.findByRole('textbox', { name: /Your message to/ }), 'Again.');
    const sent = fake.writes().length;
    expect(screen.getByRole('button', { name: 'Request more information' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('Reload first.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Request more information' }));
    expect(fake.writes()).toHaveLength(sent);
    expect(screen.queryByText(WRONG)).toBeNull();
  });

  it('one step lost and ANOTHER step pressed: the other is blocked too, and says an earlier step may have been done', async () => {
    const user = userEvent.setup();
    await start();
    await user.click(screen.getByRole('button', { name: 'Request more information…' }));
    await user.type(await screen.findByRole('textbox', { name: /Your message to/ }), 'Please explain.');
    undos.push(loseNextWrite(false));
    await user.click(screen.getByRole('button', { name: 'Request more information' }));
    await screen.findByText('We could not tell whether it was done.');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByRole('button', { name: 'Data' }));
    await user.type(await screen.findByRole('textbox', { name: /Why should Data review it/ }), 'Data too.');
    const sent = fake.writes().length;
    expect(screen.getByRole('button', { name: /^Add Data/ })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('An earlier step may have been done. Reload first.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Add Data/ }));
    expect(fake.writes()).toHaveLength(sent);
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText('An earlier step may have been done. Reload first.')).toBeNull());
    expect(screen.getByRole('textbox', { name: /Why should Data review it/ })).toHaveValue('Data too.');
  });

  it('a read that keeps failing keeps the person held, says so each time, and offers Reload each time', async () => {
    const user = userEvent.setup();
    await start();
    undos.push(loseNextWrite(false));
    await user.click(await screen.findByRole('button', { name: /Send to domain review/ }));
    await screen.findByText('We could not tell whether it was done.');
    undos.push(failGets(/\/submissions\/r1$/));
    for (let i = 0; i < 2; i += 1) {
      await user.click(screen.getByRole('button', { name: 'Reload' }));
      expect(await screen.findByText(/could not be read yet, so it is still not known/)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
    }
    await user.click(screen.getByRole('button', { name: /Send to domain review/ }));
    expect(fake.writes()).toHaveLength(0);
  });

  it('Reload pressed twice quickly reads once, plus one catch-up of the answers, and shows no error', async () => {
    const user = userEvent.setup();
    await start();
    undos.push(loseNextWrite(false));
    await user.click(await screen.findByRole('button', { name: /Send to domain review/ }));
    await screen.findByText('We could not tell whether it was done.');
    const reads = (): number => fake.calls.filter((c) => c.method === 'GET' && /\/submissions\/r1$/.test(c.path)).length;
    const before = reads();
    const reload = screen.getByRole('button', { name: 'Reload' });
    await Promise.all([user.click(reload), user.click(reload)]);
    await waitFor(() => expect(screen.queryByText('We could not tell whether it was done.')).toBeNull());
    // One read by the Reload and one catch-up of the answers (the form takes a version only together with its answers); the second press adds none.
    expect(reads() - before).toBeLessThanOrEqual(2);
    expect(screen.queryByText(/could not be read yet/)).toBeNull();
  });
});
