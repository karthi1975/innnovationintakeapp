/** The intake contact panel keeps typed words when the saved contact changes, and replacing it is a clear choice. */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { FakeSponsorAdminApi } from '../../test/fakeSponsorAdminApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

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

const panel = () => screen.getByRole('region', { name: 'Who submitters contact to add a sponsor' });
const nameBox = () => within(panel()).getByRole('textbox', { name: 'Name or team' });
const emailBox = () => within(panel()).getByRole('textbox', { name: 'Email' });

async function open() {
  const app = renderApp('/admin/sponsors');
  await screen.findByRole('table', { name: 'Approved sponsors' });
  return app;
}

describe('Intake contact: words typed and not saved', () => {
  it('stay when someone else changes the saved contact, with theirs shown beside, and Save replaces it', async () => {
    const user = userEvent.setup();
    const app = await open();
    await user.type(nameBox(), 'Ada team');
    await user.type(emailBox(), 'ada@example.org');
    fake.contact = { name: 'Bo team', email: 'bo@example.org' };
    fake.contactVersion = 1;
    await app.client.invalidateQueries();
    expect(await within(panel()).findByText(/Someone else changed this contact while you were typing/)).toBeInTheDocument();
    expect(within(panel()).getByText(/Saved now: Bo team, bo@example.org/)).toBeInTheDocument();
    expect(nameBox()).toHaveValue('Ada team');
    expect(emailBox()).toHaveValue('ada@example.org');
    await user.click(within(panel()).getByRole('button', { name: 'Save contact' }));
    await waitFor(() => expect(within(panel()).getByRole('status')).toHaveTextContent('Contact saved.'));
    expect(fake.contact).toEqual({ name: 'Ada team', email: 'ada@example.org' });
    expect(within(panel()).queryByText(/Someone else changed this contact while you were typing/)).toBeNull();
  });

  it('stay after a conflict answer, which says so and shows theirs; saving again replaces it', async () => {
    const user = userEvent.setup();
    await open();
    await user.type(nameBox(), 'Ada team');
    await user.type(emailBox(), 'ada@example.org');
    fake.contact = { name: 'Bo team', email: 'bo@example.org' };
    fake.contactVersion = 1; // the screen has not heard yet
    await user.click(within(panel()).getByRole('button', { name: 'Save contact' }));
    expect(await within(panel()).findByText('Someone else changed this contact since you opened it.')).toBeInTheDocument();
    expect(fake.contact).toEqual({ name: 'Bo team', email: 'bo@example.org' });
    await waitFor(() => expect(within(panel()).getByText(/Saved now: Bo team, bo@example.org/)).toBeInTheDocument());
    expect(nameBox()).toHaveValue('Ada team');
    expect(emailBox()).toHaveValue('ada@example.org');
    await user.click(within(panel()).getByRole('button', { name: 'Save contact' }));
    await waitFor(() => expect(within(panel()).getByRole('status')).toHaveTextContent('Contact saved.'));
    expect(fake.contact).toEqual({ name: 'Ada team', email: 'ada@example.org' });
  });

  it('boxes nobody typed in follow the saved contact at once', async () => {
    const app = await open();
    fake.contact = { name: 'Bo team', email: 'bo@example.org' };
    fake.contactVersion = 1;
    await app.client.invalidateQueries();
    await waitFor(() => expect(nameBox()).toHaveValue('Bo team'));
    expect(screen.queryByText(/Someone else changed this contact while you were typing/)).toBeNull();
  });
});
