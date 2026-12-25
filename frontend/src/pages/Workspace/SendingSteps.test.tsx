// H10: while a step is on its way, Cancel and Escape do nothing to it; after a failure the words, the message and Cancel are there.
import { configure, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { FakeWorkspaceApi } from '../../test/fakeWorkspaceApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

configure({ asyncUtilTimeout: 4000 });

let fake: FakeWorkspaceApi;
beforeEach(() => {
  fake = new FakeWorkspaceApi();
  fake.install();
  usePersonaStore.setState({ personaId: 'bea-lin' });
});
afterEach(() => {
  fake.uninstall();
  usePersonaStore.setState({ personaId: null });
});

const reopen = { transitionId: 'reopen', label: 'Reopen', allowed: true, reasons: [], reason: 'required' as const };
const routed = () => fake.sampleRows().map((r) => (r.routed === null ? { ...r, routed: false } : r));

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

describe.each(KINDS)('H10: $name on its way', (k) => {
  const start = async (user: ReturnType<typeof userEvent.setup>) => {
    fake.add({ id: 'r1', stage: 'assessment', rows: routed(), noConfirmationNeeded: true, confirmation: { state: 'confirmed', reasons: [] } as never, extraActions: [reopen] });
    renderApp('/submissions/r1/workspace', {});
    await screen.findByRole('heading', { level: 1, name: /INN-2026-/ });
    const scope = within((await k.open(user)) as HTMLElement);
    await user.type(scope.getByRole('textbox', { name: k.box }), 'Words that must not be lost.');
    let release = (): void => undefined;
    fake.holdWrite = new Promise<void>((r) => (release = r));
    await user.click(scope.getByRole('button', { name: k.confirm }));
    await scope.findByText('Sending\u2026');
    return {
      scope,
      release: () => {
        fake.holdWrite = null;
        release();
      },
    };
  };

  it('Cancel is not there and Escape changes nothing; when the send fails the words, the message and Cancel are there', async () => {
    const user = userEvent.setup();
    const { scope, release } = await start(user);
    expect(scope.queryByRole('button', { name: 'Cancel' })).toBeNull();
    const box = scope.getByRole('textbox', { name: k.box });
    expect(box).toHaveAttribute('readonly');
    box.focus();
    await user.keyboard('{Escape}');
    expect(scope.getByRole('textbox', { name: k.box })).toHaveValue('Words that must not be lost.');
    fake.externalEdit('r1');
    release();
    expect((await scope.findAllByText(/This request changed|It was not done/))[0]).toBeInTheDocument();
    expect(scope.getByRole('textbox', { name: k.box })).toHaveValue('Words that must not be lost.');
    expect(scope.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
  });

  it('when the send succeeds all is as before: the step is done and closed', async () => {
    const user = userEvent.setup();
    const { scope, release } = await start(user);
    expect(scope.queryByRole('button', { name: 'Cancel' })).toBeNull();
    release();
    await waitFor(() => expect(fake.writes().length).toBeGreaterThan(0));
    await waitFor(() => expect(screen.queryByRole('textbox', { name: k.box })).toBeNull());
  });
});
