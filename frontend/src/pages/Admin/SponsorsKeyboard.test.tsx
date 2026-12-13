/** Keyboard only (Equity): add a sponsor, see a duplicate email refused, fix it, edit and deactivate, set the contact. */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { FakeSponsorAdminApi } from '../../test/fakeSponsorAdminApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

type User = ReturnType<typeof userEvent.setup>;
type Find = () => HTMLElement | undefined;

let fake: FakeSponsorAdminApi;
beforeEach(() => {
  fake = new FakeSponsorAdminApi();
  fake.install();
  usePersonaStore.setState({ personaId: 'ada-park' });
});
afterEach(() => {
  fake.uninstall();
  usePersonaStore.setState({ personaId: null });
});

async function tabTo(user: User, find: Find, max = 80): Promise<HTMLElement> {
  for (let i = 0; i < max; i += 1) {
    await user.tab();
    const target = find();
    if (target && document.activeElement === target) return target;
  }
  throw new Error(`Tab never reached the element; stopped on <${document.activeElement?.tagName}> "${document.activeElement?.textContent?.slice(0, 40)}"`);
}
const role = (r: Parameters<typeof screen.queryByRole>[0], name: string | RegExp): Find => () => screen.queryByRole(r, { name }) ?? undefined;
const press = async (user: User, find: Find): Promise<void> => {
  await tabTo(user, find);
  await user.keyboard('{Enter}');
};
const typeInto = async (user: User, name: string, text: string): Promise<void> => {
  await tabTo(user, role('textbox', name));
  await user.keyboard(text);
};

describe('Keyboard only: the administrator keeps the approved list', () => {
  it('adds a sponsor, meets and fixes a duplicate email, edits and makes one inactive, sets the contact', async () => {
    const user = userEvent.setup();
    renderApp('/admin/sponsors');
    await screen.findByRole('table', { name: 'Approved sponsors' });

    await press(user, role('button', 'Add a sponsor'));
    const add = await screen.findByRole('region', { name: 'Add a sponsor' });
    await typeInto(user, 'Name', 'Jules Placeholder');
    await typeInto(user, 'Work email', 'sp1@example.org');
    await typeInto(user, 'Department', 'Cardiology');
    await typeInto(user, 'Title', 'Chief');
    await press(user, role('button', 'Save sponsor'));
    await within(add).findByText(/is already used by Quinn Example/);
    expect(within(add).getByRole('textbox', { name: 'Work email' })).toHaveFocus();

    await user.keyboard('{Control>}a{/Control}jules@example.org');
    await press(user, role('button', 'Save sponsor'));
    await waitFor(() => expect(screen.getAllByRole('status')[0]).toHaveTextContent('Jules Placeholder added.'));

    // the status radio uses the arrow keys
    await press(user, role('button', 'Edit Quinn Example'));
    const edit = await screen.findByRole('region', { name: 'Edit Quinn Example' });
    await tabTo(user, role('radio', /^Active:/));
    await user.keyboard('{ArrowDown}');
    expect(within(edit).getByRole('radio', { name: /^Inactive:/ })).toBeChecked();
    await press(user, role('button', 'Save sponsor'));
    await waitFor(() => expect(screen.getAllByRole('status')[0]).toHaveTextContent('Quinn Example is now inactive.'));

    await typeInto(user, 'Name or team', 'Intake team');
    await typeInto(user, 'Email', 'intake@example.org');
    await press(user, role('button', 'Save contact'));
    await waitFor(() => expect(fake.contact).toEqual({ name: 'Intake team', email: 'intake@example.org' }));
  });
});
