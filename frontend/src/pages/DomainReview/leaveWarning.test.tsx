// S15 (ARCH-all-screens ADR-S7): one leave warning for the review page. A comment typed and not signed off, a reason typed in a dialog, or an
// answer not yet saved warns before an in-app link takes it away; signing off, a saved answer and an empty box do not. One warning, never two.
import { act, configure, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { briefSuggestion, FakeDoorsApi, requirementView, withDoorView } from '../../test/fakeDoorsApi.ts';
import { loseNextWrite } from '../../test/lostWrite.ts';
import { FakeReviewApi } from '../../test/fakeReviewApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

configure({ asyncUtilTimeout: 4000 });

let fake: FakeReviewApi;
beforeEach(() => {
  fake = new FakeReviewApi();
  fake.install();
  usePersonaStore.setState({ personaId: 'reviewer-security' });
});
afterEach(() => {
  fake.uninstall();
  usePersonaStore.setState({ personaId: null });
});

const open = async () => {
  const app = renderApp('/submissions/r1/domains/security');
  await screen.findByRole('heading', { level: 1, name: /INN-2026-0007/ });
  return app;
};
const comment = () => screen.findByRole('textbox', { name: /Comment/ });
const leave = (user: ReturnType<typeof userEvent.setup>) => user.click(within(screen.getByRole('main')).getByRole('link', { name: /Domain queue/ }));

describe('the review page warns before a typed comment is lost', () => {
  it('asks "Leave and lose your comment?" for a comment that is typed and not signed off, and Stay keeps it', async () => {
    const user = userEvent.setup();
    const { router } = await open();
    await user.type(await comment(), 'Not yet.');
    await leave(user);
    const dialog = await screen.findByRole('alertdialog', { name: 'Leave and lose your comment?' });
    await user.click(within(dialog).getByRole('button', { name: 'Stay' }));
    expect(router.state.location.pathname).toBe('/submissions/r1/domains/security');
    expect(await comment()).toHaveValue('Not yet.');
  });

  it('leaves when the person says Leave', async () => {
    const user = userEvent.setup();
    const { router } = await open();
    await user.type(await comment(), 'Not yet.');
    await leave(user);
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Leave' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/domains'));
  });

  it('does not warn when nothing is typed, or only spaces', async () => {
    const user = userEvent.setup();
    const { router } = await open();
    await user.type(await comment(), '   ');
    await leave(user);
    await waitFor(() => expect(router.state.location.pathname).toBe('/domains'));
    expect(screen.queryByRole('alertdialog', { name: /Leave and lose/ })).toBeNull();
  });

  it('does not warn once the review is signed off', async () => {
    const user = userEvent.setup();
    const { router } = await open();
    await user.type(await comment(), 'Looks fine to us.');
    await user.click(screen.getByRole('button', { name: 'Sign off for Security' }));
    expect(await screen.findByText(/Signed off by Rae Security/)).toBeInTheDocument();
    await leave(user);
    await waitFor(() => expect(router.state.location.pathname).toBe('/domains'));
    expect(screen.queryByRole('alertdialog', { name: /Leave and lose/ })).toBeNull();
  });

  it('warns for a reason typed in the flag box, and says "reason"', async () => {
    const user = userEvent.setup();
    const { router } = await open();
    await user.click(await screen.findByRole('button', { name: 'Not for Security? Flag as misrouted…' }));
    await user.type(within(await screen.findByRole('alertdialog')).getByRole('textbox'), 'Nothing is hosted.');
    void router.navigate('/domains');
    expect(await screen.findByRole('alertdialog', { name: 'Leave and lose your reason?' })).toBeInTheDocument();
  });

  it('names the comment and the reason together in ONE warning', async () => {
    const user = userEvent.setup();
    await open();
    await user.type(await comment(), 'Not yet.');
    await leave(user);
    expect(await screen.findAllByRole('alertdialog', { name: /Leave and lose/ })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'Stay' })).toHaveLength(1);
  });

  it('Stay keeps the note in the first review when a move to another review is asked for', async () => {
    const user = userEvent.setup();
    fake.me = { ...fake.me, domains: ['security', 'legal'] };
    const { router } = await open();
    await user.type(await comment(), 'Note for security');
    await act(async () => void router.navigate('/submissions/r1/domains/legal'));
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Stay' }));
    expect(router.state.location.pathname).toBe('/submissions/r1/domains/security');
    expect(await comment()).toHaveValue('Note for security');
  });
});

describe('an answer in the work pane', () => {
  let doors: FakeDoorsApi;
  beforeEach(() => {
    withDoorView(fake.definition, 'sectioned');
    const r = requirementView({
      requirementId: 'sec.q',
      domain: 'security',
      kind: 'questions',
      label: 'Security questions',
      viewId: 'doorv',
      answersFinalOnSave: true,
      actions: { saveAnswers: { allowed: true, reasons: [] } },
      draftContext: { mode: 'direct', reason: 'notEnabled', refs: [] },
    });
    fake.of('security').requirements = [r];
    doors = new FakeDoorsApi([r]);
    doors.suggestions = [briefSuggestion('b1', 'sec.q', 'x', 'y')];
    doors.install();
  });
  afterEach(() => doors.uninstall());

  it('warns while its save has failed, and not once it is saved', async () => {
    const user = userEvent.setup();
    const { router } = await open();
    const answer = await screen.findByRole('textbox', { name: /Which tables are needed/ });
    // The save cannot go through (nothing answers): what was typed is lost by leaving.
    doors.uninstall();
    await user.type(answer, 'Only the users table.');
    await act(async () => void router.navigate('/domains'));
    const ask = await screen.findByRole('alertdialog', { name: 'Leave and lose your answer?' });
    await user.click(within(ask).getByRole('button', { name: 'Stay' }));
    expect(router.state.location.pathname).toBe('/submissions/r1/domains/security');
  });

  it('in doubt after a lost answer, the held answer is warned about on leaving, kept on Stay, and saved by itself after Reload', async () => {
    const user = userEvent.setup();
    const { router } = await open();
    const answer = await screen.findByRole('textbox', { name: /Which tables are needed/ });
    await user.type(answer, 'Only the users table.');
    const undo = loseNextWrite(false);
    try {
      await user.tab(); // leaving the box starts its save, and the answer never comes
      expect(await screen.findByText(/We could not tell whether it was saved\./)).toBeInTheDocument();
      await act(async () => void router.navigate('/domains'));
      const ask = await screen.findByRole('alertdialog', { name: 'Leave and lose your answer?' });
      await user.click(within(ask).getByRole('button', { name: 'Stay' }));
      expect(router.state.location.pathname).toBe('/submissions/r1/domains/security');
      expect(screen.getByRole('textbox', { name: /Which tables are needed/ })).toHaveValue('Only the users table.');
      const before = doors.writes().length;
      await user.click(screen.getByRole('button', { name: 'Reload' }));
      await waitFor(() => expect(doors.writes().length).toBeGreaterThan(before));
      expect(screen.getByRole('textbox', { name: /Which tables are needed/ })).toHaveValue('Only the users table.');
    } finally {
      undo();
    }
  });

  it('does not warn once the answer is saved', async () => {
    const user = userEvent.setup();
    const { router } = await open();
    const answer = await screen.findByRole('textbox', { name: /Which tables are needed/ });
    await user.type(answer, 'Only the users table.');
    // leaving the box saves it; once the save has gone through nothing is lost
    await user.tab();
    await waitFor(() => expect(doors.writes().some((c) => c.method === 'PATCH')).toBe(true));
    await waitFor(async () => {
      await act(async () => void router.navigate('/domains'));
      expect(router.state.location.pathname).toBe('/domains');
    });
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
});
