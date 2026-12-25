// A step on the coordinator's page whose answer was lost may have been taken: the page says it could not tell, keeps the words, offers Reload, and
// after Reload shows what truly happened. A refusal with a reason still says it was not done.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { onlineManager } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { FakeWorkspaceApi } from '../../test/fakeWorkspaceApi.ts';
import { loseNextWrite as lost } from '../../test/lostWrite.ts';
import { renderApp } from '../../test/renderApp.tsx';

let fake: FakeWorkspaceApi;
let restore: (() => void) | null = null;
beforeEach(() => {
  fake = new FakeWorkspaceApi();
  fake.install();
  usePersonaStore.setState({ personaId: 'bea-lin' });
});
afterEach(() => {
  onlineManager.setOnline(true);
  restore?.();
  restore = null;
  fake.uninstall();
  usePersonaStore.setState({ personaId: null });
});

const reopen = { transitionId: 'reopen', label: 'Reopen', allowed: true, reasons: [], reason: 'required' as const };
const routed = () => fake.sampleRows().map((r) => (r.routed === null ? { ...r, routed: false } : r));
const LOST = 'We could not tell whether it was done.';
const DONE = 'It was not done.';

const loseNextWrite = (applyFirst: boolean): void => {
  restore = lost(applyFirst);
};

interface Kind {
  name: string;
  open: (user: ReturnType<typeof userEvent.setup>) => Promise<HTMLElement | Document>;
  box: RegExp;
  confirm: string | RegExp;
}
const KINDS: Kind[] = [
  {
    name: 'a step of the foot',
    open: async (user) => {
      await user.click(screen.getByRole('button', { name: 'Request more information…' }));
      return document;
    },
    box: /Your message to/,
    confirm: 'Request more information',
  },
  {
    name: 'a routing step',
    open: async (user) => {
      await user.click(screen.getByRole('button', { name: 'Data' }));
      return document;
    },
    box: /Why should Data review it/,
    confirm: /^Add Data/,
  },
  {
    name: 'a step in Details',
    open: async (user) => {
      await user.click(screen.getByRole('button', { name: /^Details/ }));
      const dialog = await screen.findByRole('dialog', { name: 'Details' });
      await user.click(within(dialog).getByRole('button', { name: 'Reopen…' }));
      return dialog;
    },
    box: /Why is it being reopened/,
    confirm: 'Reopen',
  },
];

const start = async () => {
  fake.add({ id: 'r1', stage: 'assessment', rows: routed(), noConfirmationNeeded: true, confirmation: { state: 'confirmed', reasons: [] } as never, extraActions: [reopen] });
  renderApp('/submissions/r1/workspace', {});
  await screen.findByRole('heading', { level: 1, name: /INN-2026-/ });
};

describe.each(KINDS)('a lost answer on $name', (k) => {
  it('says it could not tell, keeps the words, blocks a second press, and after Reload the words can be sent again', async () => {
    const user = userEvent.setup();
    await start();
    const scope = within((await k.open(user)) as HTMLElement);
    await user.type(scope.getByRole('textbox', { name: k.box }), 'Words that must not be lost.');
    loseNextWrite(false);
    await user.click(scope.getByRole('button', { name: k.confirm }));
    // Said once, beside the step that was pressed, not again in the foot.
    expect(await screen.findAllByText(LOST)).toHaveLength(1);
    expect(scope.queryByText(DONE)).toBeNull();
    expect(scope.getByRole('textbox', { name: k.box })).toHaveValue('Words that must not be lost.');
    expect(scope.getByRole('button', { name: k.confirm })).toHaveAttribute('aria-disabled', 'true');
    expect(fake.writes()).toHaveLength(0);
    await user.click(scope.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText(LOST)).toBeNull());
    // The page starts again from the fresh request. A step in Details is opened again by the person; the words come back with it.
    const again = within(
      k.name === 'a step in Details' ? ((await k.open(user).catch(async () => await screen.findByRole('dialog', { name: 'Details' }))) as HTMLElement) : document.body,
    );
    expect(again.getByRole('textbox', { name: k.box })).toHaveValue('Words that must not be lost.');
    await user.click(again.getByRole('button', { name: k.confirm }));
    await waitFor(() => expect(fake.writes().length).toBeGreaterThan(0));
  });
});

describe('a lost answer on a step without a box', () => {
  it('"Send to domain review": says it could not tell, with Reload, and not that it failed', async () => {
    const user = userEvent.setup();
    await start();
    loseNextWrite(true);
    await user.click(await screen.findByRole('button', { name: /Send to domain review/ }));
    expect(await screen.findByText(LOST)).toBeInTheDocument();
    expect(screen.queryByText('That did not work.')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText(LOST)).toBeNull());
  });
});

describe('a lost answer that the server did take', () => {
  it('after Reload the page shows what truly happened: the new stage, no step offered, the words only to copy', async () => {
    const user = userEvent.setup();
    await start();
    expect(screen.getByText(/Being assessed/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Request more information…' }));
    await user.type(await screen.findByRole('textbox', { name: /Your message to/ }), 'Please explain.');
    loseNextWrite(true);
    await user.click(screen.getByRole('button', { name: 'Request more information' }));
    await screen.findByText(LOST);
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText(LOST)).toBeNull());
    expect(screen.queryByText(DONE)).toBeNull();
    expect(fake.writes()).toHaveLength(1);
    // The new stage, in words.
    expect(await screen.findByText(/Waiting for the submitter/)).toBeInTheDocument();
    expect(screen.queryByText(/Being assessed/)).toBeNull();
    // The step is no longer offered, and the words do not invite a second send: they are only there to be copied.
    expect(screen.queryByRole('button', { name: 'Request more information' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Request more information…' })).toBeNull();
    expect(screen.getByText(/That step is no longer here\. Your words, so that you can copy them:/)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Your words' })).toHaveAttribute('readonly');
  });
});

describe('Reload while the browser is offline', () => {
  it('reads nothing, so the doubt stays and the step stays blocked; back online, Reload settles it', async () => {
    const user = userEvent.setup();
    await start();
    await user.click(screen.getByRole('button', { name: 'Request more information…' }));
    await user.type(await screen.findByRole('textbox', { name: /Your message to/ }), 'Please explain.');
    loseNextWrite(false);
    await user.click(screen.getByRole('button', { name: 'Request more information' }));
    await screen.findByText(LOST);
    onlineManager.setOnline(false);
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    expect(await screen.findByText(/could not be read yet/)).toBeInTheDocument();
    expect(screen.getByText(LOST)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Request more information' })).toHaveAttribute('aria-disabled', 'true');
    onlineManager.setOnline(true);
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText(LOST)).toBeNull());
    expect(screen.getByRole('textbox', { name: /Your message to/ })).toHaveValue('Please explain.');
  });
});

describe('after a lost answer that the server took, Reload leaves the page ready to go on', () => {
  it('the next step goes through the first time: no "This request changed"', async () => {
    const user = userEvent.setup();
    await start();
    await user.click(screen.getByRole('button', { name: 'Data' }));
    await user.type(await screen.findByRole('textbox', { name: /Why should Data review it/ }), 'Data too.');
    loseNextWrite(true);
    await user.click(screen.getByRole('button', { name: /^Add Data/ }));
    await screen.findByText(LOST);
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText(LOST)).toBeNull());
    // The Data step was taken, so its words are only shown to be copied; the person is done with them and goes on.
    await user.click(await screen.findByRole('button', { name: 'Done' }));
    const before = fake.writes().length;
    await user.click(await screen.findByRole('button', { name: 'Request more information…' }));
    await user.type(await screen.findByRole('textbox', { name: /Your message to/ }), 'One more thing.');
    await user.click(screen.getByRole('button', { name: 'Request more information' }));
    await waitFor(() => expect(fake.writes().length).toBe(before + 1));
    expect(screen.queryByText(/This request changed/)).toBeNull();
  });
});
