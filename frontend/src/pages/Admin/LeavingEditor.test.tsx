/** Leaving the editor page would give up what is not saved, so the page asks first (the app's one leave warning). */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { editorRegion, installFakeAdmin, nav, openEditor, selectQuestion } from '../../test/adminHarness.tsx';

const { fake } = installFakeAdmin();
const short = () => within(editorRegion()).getByRole('textbox', { name: /^Short name/ });
const LONG = 'A short name that is far too long';
const COST = '?area=question&item=q.cost';

describe('Leaving the editor page', () => {
  it('asks when an item is marked "Not saved"; Stay keeps the words; another item is not leaving', async () => {
    const user = userEvent.setup();
    const app = await openEditor(fake(), COST);
    await user.type(short(), LONG);
    await selectQuestion(user, 'How many people will use it?');
    expect(screen.queryByRole('alertdialog')).toBeNull();
    await act(async () => void (await app.router.navigate('/admin')));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Your text is not saved.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Stay' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(within(nav()).getByRole('button', { name: /^What will it cost/ })).toHaveTextContent('Not saved');
  });

  it('asks on the browser’s Back too, when the person is still in the box', async () => {
    const user = userEvent.setup();
    const app = await openEditor(fake(), COST);
    await act(async () => void (await app.router.navigate(`/admin/types/innovation${COST}&tab=checks`)));
    await user.type(short(), LONG);
    await act(async () => {
      fireEvent.popState(window);
      await app.router.navigate('/admin');
    });
    expect(await screen.findByRole('alertdialog')).toHaveTextContent('Your text is not saved.');
  });

  it('asks for an edit that could not be saved and for a new question that was not added; with nothing unsaved it does not ask', async () => {
    const user = userEvent.setup();
    const app = await openEditor(fake(), COST);
    fake().failEdits = 1;
    await user.type(short(), 'Cost');
    await user.tab();
    await screen.findByText('Not saved.');
    await user.click(within(nav()).getByRole('button', { name: 'Add a question' }));
    await user.type((await within(editorRegion()).findAllByRole('textbox'))[0]!, 'Who pays?');
    await act(async () => void (await app.router.navigate('/admin')));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('Your new question and your last edit are not saved.');
    await user.click(within(dialog).getByRole('button', { name: 'Leave' }));
    await waitFor(() => expect(app.router.state.location.pathname).toBe('/admin'));
  });

  it('does not ask when everything is saved', async () => {
    const user = userEvent.setup();
    const app = await openEditor(fake(), COST);
    await user.type(short(), 'Cost');
    await user.tab();
    await screen.findByText(/^Saved /);
    await act(async () => void (await app.router.navigate('/admin')));
    expect(app.router.state.location.pathname).toBe('/admin');
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
});
