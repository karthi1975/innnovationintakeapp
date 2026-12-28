/** W7 and W15: the editor opens on the server's current draft, and a failed edit is never forgotten. */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { editorRegion, installFakeAdmin, openEditor, selectQuestion } from '../../test/adminHarness.tsx';

const { fake } = installFakeAdmin();
type User = ReturnType<typeof userEvent.setup>;

async function reword(user: User, question: string, to: string): Promise<void> {
  await selectQuestion(user, question);
  const box = within(editorRegion()).getByRole('textbox', { name: /^Question/ });
  await user.clear(box);
  await user.type(box, to);
  await user.tab();
}
const labelOf = (id: string): string | undefined => fake().draftOf().definition.questions.find((q) => q.id === id)?.label;

describe('W7: reopening the editor shows the current draft', () => {
  async function leaveAndComeBack(user: User): Promise<void> {
    await user.click(screen.getByRole('button', { name: 'Version history' }));
    await user.click(await screen.findByRole('link', { name: 'All versions' }));
    await screen.findByRole('link', { name: 'Back to the editor' });
    await user.click(screen.getByRole('link', { name: 'Back to the editor' }));
    await screen.findByRole('navigation', { name: 'Areas of the definition' });
  }

  it('shows the edit just made, counts it, and a further edit saves without a conflict', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await reword(user, 'How many people will use it?', 'How many staff will use it?');
    await screen.findByText(/^Saved /);
    await leaveAndComeBack(user);
    expect(await screen.findByText(/· 1 change$/)).toBeInTheDocument();
    await selectQuestion(user, 'How many staff will use it?');
    const box = within(editorRegion()).getByRole('textbox', { name: /^Question/ });
    expect(box).toHaveValue('How many staff will use it?');
    expect(screen.getByRole('button', { name: 'Publish…' })).not.toHaveAttribute('aria-disabled', 'true');
    await user.type(box, ' Roughly?');
    await user.tab();
    await screen.findByText(/^Saved /);
    expect(labelOf('q.size')).toBe('How many staff will use it? Roughly?');
    expect(screen.queryByText(/Bea Lin changed the question/)).toBeNull();
  });

  it('Discard counts what the server holds now, including another administrator’s edit made meanwhile', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await reword(user, 'How many people will use it?', 'How many staff will use it?');
    await screen.findByText(/^Saved /);
    await user.click(screen.getByRole('button', { name: 'Version history' }));
    await user.click(await screen.findByRole('link', { name: 'All versions' }));
    await screen.findByRole('link', { name: 'Back to the editor' });
    fake().otherAdminEdit({ op: 'update', collection: 'question', id: 'q.cost', set: { label: 'What is the total cost?' } });
    await user.click(screen.getByRole('link', { name: 'Back to the editor' }));
    await screen.findByRole('navigation', { name: 'Areas of the definition' });
    await user.click(screen.getByRole('button', { name: 'Discard draft…' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(await within(dialog).findByText(/You will lose 2 unpublished changes\./)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Discard 2 changes' })).toBeInTheDocument();
  });
});

describe('W15: failed edits are all kept until they are sent', () => {
  it('stays Not saved after a later edit succeeds, and Try again sends the failed edit', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    fake().failEdits = 1;
    await reword(user, 'How many people will use it?', 'How many staff will use it?');
    await screen.findByText('Not saved.');
    await reword(user, 'What will it cost?', 'What is the total cost?');
    await new Promise((r) => setTimeout(r, 300));
    expect(labelOf('q.cost')).toBe('What is the total cost?');
    expect(screen.queryByText(/^Saved /)).toBeNull();
    expect(screen.getByText('Not saved.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByText(/^Saved /);
    expect(labelOf('q.size')).toBe('How many staff will use it?');
    expect(labelOf('q.cost')).toBe('What is the total cost?');
  });

  it('two failed edits are both sent by Try again, in the order they were made', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    fake().failEdits = 2;
    await reword(user, 'How many people will use it?', 'How many staff will use it?');
    await screen.findByText('Not saved.');
    await reword(user, 'What will it cost?', 'What is the total cost?');
    await new Promise((r) => setTimeout(r, 300));
    expect(labelOf('q.size')).toBe('How many people will use it?');
    expect(labelOf('q.cost')).toBe('What will it cost?');
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByText(/^Saved /);
    expect(labelOf('q.size')).toBe('How many staff will use it?');
    expect(labelOf('q.cost')).toBe('What is the total cost?');
    const sent = fake().edits().slice(-2);
    expect(sent.map((e) => (e.edit as { id?: string }).id)).toEqual(['q.size', 'q.cost']);
  });

  it('discarding the draft forgets the failed edits', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    fake().failEdits = 1;
    await reword(user, 'How many people will use it?', 'How many staff will use it?');
    await screen.findByText('Not saved.');
    await user.click(screen.getByRole('button', { name: 'Discard draft…' }));
    const dialog = await screen.findByRole('alertdialog');
    await within(dialog).findByText(/You will lose edits not saved in 1 item\./);
    await user.click(within(dialog).getByRole('button', { name: 'Discard the draft' }));
    await screen.findByText('The draft of Innovation was discarded.');
    expect(screen.queryByText('Not saved.')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });
});

describe('F5: a failed re-read keeps the editor', () => {
  it('keeps the editor and says so, with Try again; Try again reads it again', async () => {
    const user = userEvent.setup();
    const { api } = await import('../../services/api.ts');
    const { onlineManager } = await import('@tanstack/react-query');
    const { act } = await import('@testing-library/react');
    const { AxiosError } = await import('axios');
    await openEditor(fake());
    await reword(user, 'How many people will use it?', 'How many staff will use it?');
    await screen.findByText(/^Saved /);
    const real = api.defaults.adapter;
    api.defaults.adapter = ((c: never) => Promise.reject(new AxiosError('Network Error', 'ERR_NETWORK', c))) as never;
    act(() => onlineManager.setOnline(false));
    act(() => onlineManager.setOnline(true));
    expect(await screen.findByText(/We could not refresh the draft/)).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Areas of the definition' })).toBeInTheDocument();
    api.defaults.adapter = real as never;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByText(/We could not refresh the draft/)).toBeNull());
    expect(screen.getByRole('navigation', { name: 'Areas of the definition' })).toBeInTheDocument();
  });
});

describe('F5: lost access is not hidden behind the editor', () => {
  it.each([403, 404])('a re-read that fails with %i shows the error, not the old editor', async (status) => {
    const user = userEvent.setup();
    const { api } = await import('../../services/api.ts');
    const { onlineManager } = await import('@tanstack/react-query');
    const { act } = await import('@testing-library/react');
    const { AxiosError } = await import('axios');
    await openEditor(fake());
    await reword(user, 'How many people will use it?', 'How many staff will use it?');
    await screen.findByText(/^Saved /);
    const real = api.defaults.adapter;
    api.defaults.adapter = ((c: never) => Promise.reject(new AxiosError('Gone', String(status), c, {}, { data: { error: { code: status === 403 ? 'FORBIDDEN' : 'NOT_FOUND', message: 'No access.' } }, status, statusText: '', headers: {}, config: c }))) as never;
    act(() => onlineManager.setOnline(false));
    act(() => onlineManager.setOnline(true));
    expect(await screen.findByText(/No access\./)).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Areas of the definition' })).toBeNull();
    api.defaults.adapter = real as never;
  });
});

describe('Discard waits for the server count', () => {
  it('says it is counting and keeps the button off until the count is known', async () => {
    const user = userEvent.setup();
    const { api } = await import('../../services/api.ts');
    await openEditor(fake());
    await reword(user, 'How many people will use it?', 'How many staff will use it?');
    await screen.findByText(/^Saved /);
    const real = api.defaults.adapter as unknown as (c: { url?: string }) => Promise<unknown>;
    api.defaults.adapter = ((c: { url?: string }) => (/draft\/diff$/.test(c.url ?? '') ? new Promise((r) => setTimeout(r, 400)).then(() => real(c)) : real(c))) as never;
    await user.click(screen.getByRole('button', { name: 'Discard draft…' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText(/Counting the unpublished changes/)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Discard the draft' })).toHaveAttribute('aria-disabled', 'true');
    expect(await within(dialog).findByText(/You will lose 1 unpublished change\./)).toBeInTheDocument();
    api.defaults.adapter = real as never;
  });
});
