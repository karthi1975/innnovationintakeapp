/** The intake contact panel keeps typed words when the saved contact changes, and replacing it is a clear choice. */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { FakeSponsorAdminApi } from '../../test/fakeSponsorAdminApi.ts';
import { renderApp } from '../../test/renderApp.tsx';
import { api } from '../../services/api.ts';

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

describe('Intake contact: own saves and the next change by someone else, in either order', () => {
  /** The answer to the contact save is held back, so the refreshed list can be drawn first. */
  function slowAnswer(ms: number): void {
    const real = api.defaults.adapter as unknown as (c: { url?: string; method?: string }) => Promise<unknown>;
    api.defaults.adapter = ((c: { url?: string; method?: string }) =>
      c.method === 'put' && /intake-contact/.test(c.url ?? '') ? real(c).then((r) => new Promise((res) => setTimeout(() => res(r), ms))) : real(c)) as never;
  }

  it.each([
    ['Save contact', 'saves', 'Contact saved.'],
    ['Remove contact', 'removes', 'Contact removed.'],
  ])('%s: the list is drawn before the answer arrives, and a later change by someone else still keeps typed words', async (button, _what, said) => {
    const user = userEvent.setup();
    fake.contact = { name: 'First team', email: 'first@example.org' };
    fake.contactVersion = 1;
    const app = await open();
    await waitFor(() => expect(nameBox()).toHaveValue('First team'));
    slowAnswer(500);
    if (button === 'Save contact') {
      await user.clear(nameBox());
      await user.type(nameBox(), 'Ada team');
    }
    await user.click(within(panel()).getByRole('button', { name: button }));
    await app.client.invalidateQueries(); // the new version is drawn now, before the answer
    await waitFor(() => expect(within(panel()).getByRole('status')).toHaveTextContent(said));
    // later: she types, and another administrator changes the contact
    await user.clear(nameBox());
    await user.type(nameBox(), 'More words');
    fake.contact = { name: 'Bo team', email: 'bo@example.org' };
    fake.contactVersion += 1;
    await app.client.invalidateQueries();
    expect(await within(panel()).findByText(/Someone else changed this contact while you were typing/)).toBeInTheDocument();
    expect(nameBox()).toHaveValue('More words');
  });
});

describe('Sponsor form: words typed and not saved', () => {
  const form = (name: string) => screen.getByRole('region', { name });
  it('stay when someone else changes the sponsor (no conflict yet), theirs is said beside them, boxes nobody typed in follow', async () => {
    const user = userEvent.setup();
    const app = await open();
    await user.click(screen.getByRole('button', { name: 'Edit Quinn Example' }));
    const f = form('Edit Quinn Example');
    await user.clear(within(f).getByRole('textbox', { name: 'Department' }));
    await user.type(within(f).getByRole('textbox', { name: 'Department' }), 'My Department');
    fake.changedElsewhere('sp1', { title: 'Their Title', department: 'Their Department' });
    await app.client.invalidateQueries();
    await waitFor(() => expect(within(f).getByRole('textbox', { name: 'Title' })).toHaveValue('Their Title'));
    expect(within(f).getByRole('textbox', { name: 'Department' })).toHaveValue('My Department');
    expect(await within(f).findByText(/Someone else changed this to “Their Department” while you were typing/)).toBeInTheDocument();
    await user.click(within(f).getByRole('button', { name: 'Save sponsor' }));
    await waitFor(() => expect(screen.getAllByRole('status')[0]).toHaveTextContent('Quinn Example saved.'));
    expect(fake.writes().at(-1)).toMatchObject({ body: { expectedVersion: 2, department: 'My Department', title: 'Their Title' } });
  });

  it('typed back to what is saved: the warning goes', async () => {
    const user = userEvent.setup();
    const app = await open();
    await user.click(screen.getByRole('button', { name: 'Edit Quinn Example' }));
    const f = form('Edit Quinn Example');
    await user.type(within(f).getByRole('textbox', { name: 'Department' }), ' more');
    fake.changedElsewhere('sp1', { department: 'Their Department' });
    await app.client.invalidateQueries();
    await within(f).findByText(/Someone else changed this to/);
    await user.clear(within(f).getByRole('textbox', { name: 'Department' }));
    await user.type(within(f).getByRole('textbox', { name: 'Department' }), 'Their Department');
    expect(within(f).queryByText(/Someone else changed this to/)).toBeNull();
  });
});

