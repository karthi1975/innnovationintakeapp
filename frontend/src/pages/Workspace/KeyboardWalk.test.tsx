import { configure, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { FakeWorkspaceApi } from '../../test/fakeWorkspaceApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

// Dialogs and a long form render slowly when the whole suite runs at once: wait longer, never poll for less.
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

type User = ReturnType<typeof userEvent.setup>;
/** Press Tab until focus is on the element `find` returns (a keyboard user's search), at most `max` times. */
async function tabTo(user: User, find: () => HTMLElement | undefined, max = 120): Promise<HTMLElement> {
  for (let i = 0; i < max; i += 1) {
    await user.tab();
    const target = find();
    if (target && document.activeElement === target) return target;
  }
  throw new Error(`Tab never reached the element; stopped on <${document.activeElement?.tagName}> "${document.activeElement?.textContent?.slice(0, 40)}"`);
}
const button = (name: string | RegExp) => () => screen.queryByRole('button', { name }) ?? undefined;
const link = (name: string | RegExp) => () => screen.queryByRole('link', { name }) ?? undefined;
const textbox = (name: RegExp) => () => screen.queryByRole('textbox', { name }) ?? undefined;
const press = async (user: User, find: () => HTMLElement | undefined): Promise<void> => {
  await tabTo(user, find);
  await user.keyboard('{Enter}');
};

describe('Keyboard only: the analyst takes a request from the queue to domain review (Equity, Flexibility)', () => {
  it('assign to me, open, confirm the carried answers, answer, start assessment, decide Innovation, confirm routing, send', async () => {
    const user = userEvent.setup();
    fake.add({ id: 'r1', carried: [fake.carriedItem('risk.ai', true), fake.carriedItem('fit.phi', { value: true, describe: 'Dates only.' })] });
    renderApp('/');
    await screen.findByRole('heading', { level: 1, name: 'Work queue' });
    await screen.findByText('Bedside discharge checklist');

    // the queue: assign to me from the preview beside the list, still on the list
    await press(user, button('Assign to me'));
    await screen.findByText(/Assigned to you\./);
    expect(fake.records.get('r1')?.assignee?.name).toBe('Bea Lin');

    // open the request from its reference
    await press(user, link(/^INN-2026-0001 /));
    await screen.findByRole('heading', { level: 1, name: /Bedside discharge checklist/ });

    // read the proposals, then confirm them all
    await press(user, button('Confirm all 2'));
    await screen.findByText('All confirmed');

    // answer a question, and publish it
    await tabTo(user, textbox(/What value does it bring/));
    await user.keyboard('Saves nurse time.');
    await press(user, button('Mark answered: What value does it bring?'));
    await waitFor(() => expect(fake.records.get('r1')?.pending).not.toContain('fit.value'));
    expect(screen.queryByText('Not yet visible to the submitter')).toBeNull();

    // start assessment
    await press(user, button('Start assessment'));
    await screen.findByText('Being assessed');
    await screen.findByRole('button', { name: 'Route to Innovation…' });

    // routing: decide Innovation by hand with a reason, confirm, send
    await press(user, button('Route to Innovation…'));
    await screen.findByRole('alertdialog');
    // Fluent's dialog traps focus with Tabster, which does not run in jsdom: focus is placed by hand inside the dialog only.
    screen.getByRole('textbox', { name: /Why should Innovation review it/ }).focus();
    await user.keyboard('Licensing interest.');
    screen.getByRole('button', { name: 'Route to Innovation' }).focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await press(user, button('Confirm routing'));
    await screen.findByText('Routing is confirmed by Bea Lin.');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Send to domain review' })).not.toHaveAttribute('aria-disabled', 'true'));
    await press(user, button('Send to domain review'));
    await waitFor(() => expect(fake.records.get('r1')?.stage).toBe('domainReview'));
    // Typing is saved in as many private saves as the pauses made; exactly one save marks it answered.
    expect(
      fake
        .writes()
        .filter((c) => c.method !== 'PATCH')
        .map((c) => `${c.method} ${c.path}`),
    ).toEqual([
      'PUT /submissions/r1/assignee',
      'POST /submissions/r1/carried/confirm',
      'POST /submissions/r1/transitions',
      'PUT /submissions/r1/routing/innovation',
      'POST /submissions/r1/routing/confirm',
      'POST /submissions/r1/transitions',
    ]);
    expect(fake.patches().filter((c) => (c.body as { commit?: boolean }).commit === true)).toHaveLength(1);
  });
});
