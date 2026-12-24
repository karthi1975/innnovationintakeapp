/** A failed re-read of the requester's request page keeps the page; access refused or a missing request removes it. */
import { configure, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { COMPLETE_ROUND1, FakeSubmissionApi } from '../../test/fakeSubmissionApi.ts';
import { failGets, reread } from '../../test/rereads.ts';
import { renderApp } from '../../test/renderApp.tsx';

configure({ asyncUtilTimeout: 4000 });
let fake: FakeSubmissionApi;
let undo: (() => void) | undefined;
beforeEach(() => {
  fake = new FakeSubmissionApi();
  fake.install();
  fake.add({ id: 'a1', stage: 'triage', reference: 'INN-2026-0003', answers: COMPLETE_ROUND1 });
});
afterEach(() => {
  undo?.();
  undo = undefined;
  fake.uninstall();
});
const open = async () => {
  const { client } = renderApp('/submissions/a1');
  return { client, heading: await screen.findByRole('heading', { level: 1, name: 'Bedside discharge checklist' }) };
};

describe('the request page when a re-read fails', () => {
  it('keeps the page (the same elements, what was opened stays open) with a notice, and Try again works', async () => {
    const user = userEvent.setup();
    const { client, heading } = await open();
    const answers = (await screen.findByText('Your answers (7)')).closest('details') as HTMLDetailsElement;
    await user.click(screen.getByText('Your answers (7)'));
    expect(answers.open).toBe(true);
    undo = failGets(/\/submissions\/a1$/);
    await reread(client);
    expect(await screen.findByText(/could not refresh this page/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Bedside discharge checklist' })).toBe(heading);
    expect(answers.open).toBe(true);
    undo();
    undo = undefined;
    await user.click(within(screen.getByText(/could not refresh this page/i).closest('[role=alert]') as HTMLElement).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByText(/could not refresh this page/i)).toBeNull());
    expect(screen.getByRole('heading', { level: 1, name: 'Bedside discharge checklist' })).toBe(heading);
  });

  it.each([403, 404] as const)('removes the page when the re-read says %s', async (status) => {
    const { client } = await open();
    undo = failGets(/\/submissions\/a1$/, status);
    await reread(client);
    await waitFor(() => expect(screen.queryByRole('heading', { level: 1, name: 'Bedside discharge checklist' })).toBeNull());
  });
});
