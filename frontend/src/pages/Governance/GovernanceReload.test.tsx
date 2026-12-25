/** Reload after a step whose answer was lost: the page stays "unconfirmed" until a read that started after the press has succeeded. */
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { api } from '../../services/api.ts';
import { inGovernance, kit, openGovernance, RECORD, setupGovernanceFake } from '../../test/governanceKit.ts';
import { failGets, reread } from '../../test/rereads.ts';

setupGovernanceFake();
const fake = () => kit.fake;
const record = () => screen.getByRole('button', { name: RECORD });
let undo: (() => void) | null = null;
afterEach(() => {
  undo?.();
  undo = null;
});
const asAdmin = () => {
  fake().me = { ...fake().me, oid: 'ada-oid', name: 'Ada Park', roles: ['admin'] };
};

/** GET requests whose path matches wait until released. */
function holdGets(path: RegExp): { release: () => void; undo: () => void } {
  const inner = api.defaults.adapter as (c: never) => Promise<unknown>;
  let release = (): void => undefined;
  const gate = new Promise<void>((r) => (release = r));
  api.defaults.adapter = (async (c: { method?: string; url?: string }) => {
    if ((c.method ?? 'get').toLowerCase() === 'get' && path.test(c.url ?? '')) await gate;
    return inner(c as never);
  }) as never;
  return { release, undo: () => (api.defaults.adapter = inner as never) };
}

describe('Reload after a lost answer on the record step', () => {
  it('while reading it says so; if the read fails it stays unconfirmed, says the request could not be read, and keeps Reload', async () => {
    const user = userEvent.setup();
    inGovernance();
    fake().lostAnswerAfterApplying = true;
    await openGovernance();
    await user.click(await screen.findByRole('radio', { name: 'Declined' }));
    await user.click(record());
    const note = (await screen.findByText(/We could not confirm that the decision was recorded\./)).closest<HTMLElement>('[role=alert]')!;
    undo = failGets(/\/submissions\/r1$/);
    await user.click(within(note).getByRole('button', { name: 'Reload' }));
    expect(await screen.findByText(/The request could not be read yet\./)).toBeInTheDocument();
    expect(record()).toHaveAttribute('aria-disabled', 'true');
    const writes = fake().writes().length;
    await user.click(record());
    expect(fake().writes()).toHaveLength(writes);
    undo();
    undo = null;
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    expect(await screen.findByText('The decision was recorded.')).toBeInTheDocument();
    expect(screen.queryByText(/Nothing was recorded/)).toBeNull();
  });

  it('while the read is under way the button stays blocked and the page says it is reading', async () => {
    const user = userEvent.setup();
    inGovernance();
    fake().lostAnswerAfterApplying = true;
    await openGovernance();
    await user.click(await screen.findByRole('radio', { name: 'Declined' }));
    await user.click(record());
    const note = (await screen.findByText(/We could not confirm that the decision was recorded\./)).closest<HTMLElement>('[role=alert]')!;
    const held = holdGets(/\/submissions\/r1$/);
    await user.click(within(note).getByRole('button', { name: 'Reload' }));
    expect(await screen.findByText(/Reading the request again…/)).toBeInTheDocument();
    expect(record()).toHaveAttribute('aria-disabled', 'true');
    await act(async () => held.release());
    held.undo();
    expect(await screen.findByText('The decision was recorded.')).toBeInTheDocument();
  });
});

describe('Reload after a lost answer on reopen', () => {
  it('a failed read keeps the box blocked and Reload on offer', async () => {
    const user = userEvent.setup();
    inGovernance();
    fake().stage = 'decided';
    asAdmin();
    fake().dropTransitionOnce = true;
    await openGovernance();
    await user.click(await screen.findByRole('button', { name: 'Reopen…' }));
    await user.type(await screen.findByRole('textbox', { name: 'Why is it being reopened?' }), 'Look again.');
    await user.click(screen.getByRole('button', { name: 'Reopen' }));
    await screen.findByText(/We could not confirm that it was reopened\./);
    undo = failGets(/\/submissions\/r1$/);
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    expect(await screen.findByText(/The request could not be read yet\./)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reopen' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
    undo();
    undo = null;
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText(/could not be read yet/)).toBeNull());
    expect(screen.getByRole('button', { name: 'Reopen' })).not.toHaveAttribute('aria-disabled', 'true');
  });
});

describe('who recorded a decision that appeared while the page was open', () => {
  const recordedBy = (oid: string, name: string) =>
    fake().history.push({
      id: 'h9',
      submissionId: 'r1',
      typeId: 'innovation',
      at: '2026-12-21T10:00:00.000Z',
      actor: { oid, name },
      action: 'recordDecision',
      fromStage: 'governance',
      toStage: 'decided',
      visibility: 'all',
    } as never);
  const decide = async () => {
    const app = await openGovernance();
    await screen.findByRole('radio', { name: 'Declined' });
    fake().stage = 'decided';
    fake().answers = { ...fake().answers, 'gov.decision': 'declined', 'gov.date': '2026-12-20' };
    return app;
  };

  it('this person, in another tab: "The decision was recorded."', async () => {
    inGovernance();
    const app = await decide();
    recordedBy(fake().me.oid, fake().me.name);
    await reread(app.client);
    expect(await screen.findByText('The decision was recorded.')).toBeInTheDocument();
    expect(screen.queryByText(/Someone else/)).toBeNull();
  });

  it('another person: the colleague text', async () => {
    inGovernance();
    const app = await decide();
    recordedBy('ada-oid', 'Ada Park');
    await reread(app.client);
    expect(await screen.findByText(/Someone else recorded a decision while this page was open\./)).toBeInTheDocument();
  });

  it('not known (the history cannot be read): a plain word that names no one', async () => {
    inGovernance();
    const app = await decide();
    undo = failGets(/history/);
    await reread(app.client);
    expect(await screen.findByText('A decision was recorded while this page was open. Any choices you had made here were not recorded.')).toBeInTheDocument();
    expect(screen.queryByText(/Someone else/)).toBeNull();
  });

  it('nothing is said while the history is still loading, so the text does not flip', async () => {
    inGovernance();
    const app = await decide();
    recordedBy(fake().me.oid, fake().me.name);
    const held = holdGets(/history/);
    await reread(app.client);
    expect(screen.queryByText(/A decision was recorded|Someone else|The decision was recorded/)).toBeNull();
    await act(async () => held.release());
    held.undo();
    expect(await screen.findByText('The decision was recorded.')).toBeInTheDocument();
  });

  it('after this person\'s own unconfirmed attempt with an unknown recorder: just "A decision was recorded."', async () => {
    const user = userEvent.setup();
    inGovernance();
    fake().lostAnswerAfterApplying = true;
    await openGovernance();
    await user.click(await screen.findByRole('radio', { name: 'Declined' }));
    await user.click(record());
    await screen.findByText(/We could not confirm that the decision was recorded\./);
    fake().history.length = 0;
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    expect(await screen.findByText('A decision was recorded.')).toBeInTheDocument();
  });
});
