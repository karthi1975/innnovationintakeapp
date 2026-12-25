/** What the page says when it cannot be sure (a lost answer, a refusal, a new day, a colleague) must be true, and say so in words. */
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { inGovernance, kit, openGovernance, RECORD, setupGovernanceFake } from '../../test/governanceKit.ts';
import { reread } from '../../test/rereads.ts';

setupGovernanceFake();
afterEach(() => vi.useRealTimers());
const fake = () => kit.fake;
const record = () => screen.getByRole('button', { name: RECORD });
const asAdmin = () => {
  fake().me = { ...fake().me, oid: 'ada-oid', name: 'Ada Park', roles: ['admin'] };
};
const choose = async (user: ReturnType<typeof userEvent.setup>, name = 'Declined') => user.click(await screen.findByRole('radio', { name }));

describe('a lost answer on the step', () => {
  it('is "could not confirm", blocks a second press, and after Reload shows the truth: decided, and recorded by this person', async () => {
    const user = userEvent.setup();
    inGovernance();
    fake().lostAnswerAfterApplying = true;
    await openGovernance();
    await choose(user);
    await user.click(record());
    const note = (await screen.findByText(/We could not confirm that the decision was recorded\./)).closest<HTMLElement>('[role=alert]')!;
    expect(note.textContent).not.toMatch(/not recorded|Nothing was recorded/);
    expect(record()).toHaveAttribute('aria-disabled', 'true');
    const before = fake().writes().length;
    await user.click(record());
    expect(fake().writes()).toHaveLength(before);
    await user.click(within(note).getByRole('button', { name: 'Reload' }));
    expect(await screen.findByText('The decision was recorded.')).toBeInTheDocument();
    expect(screen.queryByText(/Nothing was recorded/)).toBeNull();
    expect(screen.queryByRole('radio')).toBeNull();
  });

  it('when it was NOT stored, Reload gives back the form with every choice, and the button works again', async () => {
    const user = userEvent.setup();
    inGovernance();
    fake().dropTransitionOnce = true;
    await openGovernance();
    await choose(user, 'Deferred');
    await user.click(record());
    await user.click(within((await screen.findByText(/We could not confirm/)).closest<HTMLElement>('[role=alert]')!).getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText(/We could not confirm/)).toBeNull());
    expect(await screen.findByRole('radio', { name: 'Deferred' })).toBeChecked();
    await user.click(record());
    await waitFor(() => expect(fake().stage).toBe('decided'));
  });

  it('any 5xx on the step is the same: it may have been recorded', async () => {
    const user = userEvent.setup();
    inGovernance();
    fake().failTransitionOnce = true;
    await openGovernance();
    await choose(user);
    await user.click(record());
    const note = await screen.findByText(/We could not confirm that the decision was recorded\./);
    expect(note.closest('[role=alert]')!.textContent).not.toMatch(/not recorded/);
    expect(record()).toHaveAttribute('aria-disabled', 'true');
  });

  it('on reopen: the box is blocked until Reload, and after Reload the reason is still there and leaving warns', async () => {
    const user = userEvent.setup();
    inGovernance();
    fake().stage = 'decided';
    asAdmin();
    fake().lostAnswerAfterApplying = false;
    fake().dropTransitionOnce = true;
    await openGovernance();
    await user.click(await screen.findByRole('button', { name: 'Reopen…' }));
    await user.type(await screen.findByRole('textbox', { name: 'Why is it being reopened?' }), 'Look again.');
    await user.click(screen.getByRole('button', { name: 'Reopen' }));
    await screen.findByText(/We could not confirm that it was reopened\./);
    expect(screen.getByRole('button', { name: 'Reopen' })).toHaveAttribute('aria-disabled', 'true');
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText(/We could not confirm/)).toBeNull());
    expect(await screen.findByRole('textbox', { name: 'Why is it being reopened?' })).toHaveValue('Look again.');
    await user.click(screen.getAllByRole('link', { name: /Request/ })[0]!);
    expect(await screen.findByText(/Leave and lose your reason/)).toBeInTheDocument();
  });
});

describe('a step refused after a good save', () => {
  it("shows the server's reason, reads the request and the sign-offs again, and does not advise pressing again", async () => {
    const user = userEvent.setup();
    inGovernance();
    fake().onTransition = () => Object.assign(fake().of('legal'), { status: 'awaiting' });
    await openGovernance();
    await choose(user);
    await user.click(record());
    const said = await screen.findByText(/Legal has not signed off yet\. Your choices are saved, but the decision was not recorded\./);
    expect(said.closest('[role=alert]')!.textContent).not.toMatch(/again|press/i);
    expect((await screen.findAllByText('Waiting for Legal.')).length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: 'Go to the request page' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Declined' })).toBeChecked();
  });
});

describe('the saved answers after the last save', () => {
  it('an optional answer saved in a first attempt and cleared before the retry is sent as null', async () => {
    const user = userEvent.setup();
    inGovernance();
    const d = structuredClone(fake().definition);
    d.questions.push({ id: 'gov.note', sectionId: 'gov', label: 'Any note?', type: 'longText', groups: [] });
    d.views.find((v) => v.id === 'governanceDecision')!.questionIds.push('gov.note');
    fake().definition = d;
    fake().refuseTransitionOnce = true;
    await openGovernance();
    await choose(user, 'Approved');
    await user.type(screen.getByRole('textbox', { name: /Any note/ }), 'x');
    await user.click(record());
    await screen.findByText(/The governance body is not ready\./);
    await user.clear(screen.getByRole('textbox', { name: /Any note/ }));
    await user.click(record());
    await waitFor(() => expect(fake().stage).toBe('decided'));
    const patches = fake()
      .writes()
      .filter((w) => w.method === 'PATCH');
    expect((patches.at(-1)!.body as { answers: Record<string, unknown> }).answers['gov.note']).toBeNull();
  });
});

describe('the day changes while the page is open', () => {
  const dateBox = () => screen.getByRole('combobox', { name: /When was the decision made/ });
  const OPENED = 'December 23, 2026. This page was opened on that day. Change it if the body decided on another day.';

  it('the date never moves by itself; only the words follow the real day', async () => {
    const user = userEvent.setup();
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 23, 23, 30) });
    inGovernance();
    await openGovernance();
    await screen.findByText('Today, December 23, 2026. Change it if the body decided on another day.');
    vi.setSystemTime(new Date(2026, 11, 24, 0, 10));
    act(() => void window.dispatchEvent(new Event('focus')));
    expect(await screen.findByText(OPENED)).toBeInTheDocument();
    expect(dateBox()).toHaveValue('2026-12-23');
    // A date the person sets is just the date, and a later midnight leaves it alone.
    act(() => dateBox().focus());
    await user.clear(dateBox());
    await user.keyboard('2026-12-01{Enter}');
    expect(await screen.findByText('December 1, 2026')).toBeInTheDocument();
    vi.setSystemTime(new Date(2026, 11, 25, 0, 10));
    act(() => void window.dispatchEvent(new Event('focus')));
    expect(dateBox()).toHaveValue('2026-12-01');
  });

  it('one press after midnight sends the date the sentence showed before the press', async () => {
    const user = userEvent.setup();
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 23, 23, 59) });
    inGovernance();
    await openGovernance();
    await choose(user, 'Approved');
    vi.setSystemTime(new Date(2026, 11, 24, 0, 1));
    act(() => void window.dispatchEvent(new Event('focus')));
    expect(await screen.findByText(/Records “Approved” by EAC, December 23, 2026\./)).toBeInTheDocument();
    await user.click(record());
    await waitFor(() => expect(fake().writes()).toHaveLength(2));
    expect((fake().writes()[0]!.body as { answers: Record<string, unknown> }).answers['gov.date']).toBe('2026-12-23');
    expect(screen.queryByText(/The day changed/)).toBeNull();
  });
});

describe('notes that must not outlive what they said', () => {
  it('"The decision was recorded." goes when a re-read shows the request is no longer decided', async () => {
    const user = userEvent.setup();
    inGovernance();
    const app = await openGovernance();
    await choose(user);
    await user.click(record());
    await screen.findByText('The decision was recorded.');
    fake().stage = 'assessment';
    await reread(app.client);
    await screen.findByText(/Governance opens when every IT domain has signed off\./);
    expect(screen.queryByText('The decision was recorded.')).toBeNull();
  });

  it('"was reopened." goes when a re-read shows the request is decided again', async () => {
    const user = userEvent.setup();
    inGovernance();
    fake().stage = 'decided';
    asAdmin();
    const app = await openGovernance();
    await user.click(await screen.findByRole('button', { name: 'Reopen…' }));
    await user.type(await screen.findByRole('textbox', { name: 'Why is it being reopened?' }), 'Look again.');
    await user.click(screen.getByRole('button', { name: 'Reopen' }));
    await screen.findByText('INN-2026-0007 was reopened.');
    fake().stage = 'decided';
    await reread(app.client);
    await waitFor(() => expect(screen.queryByText(/was reopened\./)).toBeNull());
  });

  it("a colleague's decision replaces the unrecorded choices with a word about it", async () => {
    const user = userEvent.setup();
    inGovernance();
    const app = await openGovernance();
    await choose(user);
    fake().stage = 'decided';
    fake().answers = { ...fake().answers, 'gov.decision': 'approved', 'gov.date': '2026-12-20' };
    fake().history.push({
      id: 'h9',
      submissionId: 'r1',
      typeId: 'innovation',
      at: '2026-12-21T10:00:00.000Z',
      actor: { oid: 'ada-oid', name: 'Ada Park' },
      action: 'recordDecision',
      fromStage: 'governance',
      toStage: 'decided',
      visibility: 'all',
    });
    await reread(app.client);
    expect(await screen.findByText(/Someone else recorded a decision while this page was open\. Any choices you had made here were not recorded\./)).toBeInTheDocument();
  });
});

describe('the record step is not offered', () => {
  it('leaves the button unusable, with a reason', async () => {
    const user = userEvent.setup();
    inGovernance();
    fake().recordListed = false;
    await openGovernance();
    await choose(user);
    expect(record()).toHaveAttribute('aria-disabled', 'true');
    await user.click(record());
    expect(fake().writes()).toHaveLength(0);
  });
});
