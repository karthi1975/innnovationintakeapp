/** On the review page, a sign-off or a "not for us" flag whose answer was lost may have been taken: it says it could not tell, and Reload shows the truth. */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { FakeReviewApi } from '../../test/fakeReviewApi.ts';
import { loseNextWrite } from '../../test/lostWrite.ts';
import { failGets } from '../../test/rereads.ts';
import { renderApp } from '../../test/renderApp.tsx';

let fake: FakeReviewApi;
let undo: (() => void) | null = null;
beforeEach(() => {
  fake = new FakeReviewApi();
  fake.install();
  usePersonaStore.setState({ personaId: 'reviewer-security' });
});
afterEach(() => {
  undo?.();
  undo = null;
  fake.uninstall();
  usePersonaStore.setState({ personaId: null });
});

const LOST = /We could not tell whether it was (signed off|done)\./;
const open = async () => {
  renderApp('/submissions/r1/domains/security');
  await screen.findByRole('heading', { level: 1, name: /INN-2026-0007/ });
};
const signOffButton = () => screen.getByRole('button', { name: 'Sign off for Security' });

describe('a lost sign-off', () => {
  it('not taken: says it could not tell, keeps the comment, blocks a second press; after Reload the comment can be sent again', async () => {
    const user = userEvent.setup();
    await open();
    await user.type(await screen.findByRole('textbox', { name: /Comment/ }), 'Looks fine to us.');
    undo = loseNextWrite(false);
    await user.click(signOffButton());
    expect(await screen.findByText(LOST)).toBeInTheDocument();
    expect(screen.queryByText('It was not signed off.')).toBeNull();
    expect(screen.getByRole('textbox', { name: /Comment/ })).toHaveValue('Looks fine to us.');
    expect(signOffButton()).toHaveAttribute('aria-disabled', 'true');
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText(LOST)).toBeNull());
    expect(screen.getByRole('textbox', { name: /Comment/ })).toHaveValue('Looks fine to us.');
    await user.click(signOffButton());
    expect(await screen.findByText(/Signed off by Rae Security/)).toBeInTheDocument();
  });

  it('taken: after Reload the page says signed off, once, and the comment is only there to copy', async () => {
    const user = userEvent.setup();
    await open();
    await user.type(await screen.findByRole('textbox', { name: /Comment/ }), 'Looks fine to us.');
    undo = loseNextWrite(true);
    await user.click(signOffButton());
    await screen.findByText(LOST);
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    expect(await screen.findByText(/Signed off by Rae Security/)).toBeInTheDocument();
    expect(screen.queryByText(LOST)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Sign off for Security' })).toBeNull();
    expect(fake.writes()).toHaveLength(1);
  });

  it('an unrelated panel that cannot be read does not trap the reviewer in doubt', async () => {
    const user = userEvent.setup();
    await open();
    await user.type(await screen.findByRole('textbox', { name: /Comment/ }), 'Fine.');
    undo = loseNextWrite(false);
    await user.click(signOffButton());
    await screen.findByText(LOST);
    const stop = failGets(/similar|ai\//);
    try {
      await user.click(screen.getByRole('button', { name: 'Reload' }));
      await waitFor(() => expect(screen.queryByText(LOST)).toBeNull());
    } finally {
      stop();
    }
  });
});

describe('a lost "not for us" flag', () => {
  const flag = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await screen.findByRole('button', { name: 'Not for Security? Flag as misrouted…' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.type(within(dialog).getByRole('textbox'), 'No new access to non-public data.');
    return dialog;
  };

  it('not taken: could not tell, words kept, Reload, then it can be sent again', async () => {
    const user = userEvent.setup();
    await open();
    const dialog = await flag(user);
    undo = loseNextWrite(false);
    await user.click(within(dialog).getByRole('button', { name: 'Send flag on INN-2026-0007' }));
    expect(await within(dialog).findByText(LOST)).toBeInTheDocument();
    expect(within(dialog).queryByText('It was not done.')).toBeNull();
    expect(within(dialog).getByRole('textbox')).toHaveValue('No new access to non-public data.');
    await user.click(within(dialog).getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(within(dialog).queryByText(LOST)).toBeNull());
    await user.click(within(dialog).getByRole('button', { name: 'Send flag on INN-2026-0007' }));
    expect(await screen.findByText('Open: waiting for the analyst')).toBeInTheDocument();
  });

  it('taken: after Reload the flag is there and the dialog is gone, so it cannot be sent a second time', async () => {
    const user = userEvent.setup();
    await open();
    const dialog = await flag(user);
    undo = loseNextWrite(true);
    await user.click(within(dialog).getByRole('button', { name: 'Send flag on INN-2026-0007' }));
    await within(dialog).findByText(LOST);
    await user.click(within(dialog).getByRole('button', { name: 'Reload' }));
    expect(await screen.findByText('Open: waiting for the analyst')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(fake.writes()).toHaveLength(1);
  });
});
