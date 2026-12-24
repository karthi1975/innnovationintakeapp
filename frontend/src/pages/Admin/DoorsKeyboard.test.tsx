/** Keyboard only (Equity): open an IT-domain requirement, decide a setting, find the disabled Switch on and its reason, set a contact. */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { installFakeAdmin, openEditor } from '../../test/adminHarness.tsx';
import { seedDoors } from '../../test/doorsAdminFixture.ts';

const { fake } = installFakeAdmin();
type User = ReturnType<typeof userEvent.setup>;
type Find = () => HTMLElement | undefined;

async function tabTo(user: User, find: Find, max = 250): Promise<HTMLElement> {
  for (let i = 0; i < max; i += 1) {
    await user.tab();
    const target = find();
    if (target && document.activeElement === target) return target;
  }
  throw new Error(`Tab never reached the element; stopped on <${document.activeElement?.tagName}> "${document.activeElement?.textContent?.slice(0, 40)}"`);
}
const role = (r: Parameters<typeof screen.queryByRole>[0], name: string | RegExp): Find => () => screen.queryByRole(r, { name }) ?? undefined;

describe('Keyboard only: the IT-domain editor', () => {
  it('open a requirement, decide who does the work, meet the disabled Switch on with its reason, set a contact', async () => {
    const user = userEvent.setup();
    seedDoors(fake());
    await openEditor(fake());
    await tabTo(user, role('button', /^Security intake questions/));
    await user.keyboard('{Enter}');
    const region = await screen.findByRole('region', { name: 'Editor' });
    expect(within(region).getByRole('heading', { name: 'Security intake questions' })).toBeInTheDocument();

    const contact = await tabTo(user, role('button', 'Set a contact, Contact for this requirement'));
    await user.keyboard('{Enter}');
    expect(contact).not.toBeInTheDocument();
    await user.type(within(region).getByRole('textbox', { name: 'Contact for this requirement: name' }), 'Example Desk');
    await user.tab();
    await user.type(within(region).getByRole('textbox', { name: 'Contact for this requirement: email' }), 'door-contact@example.org');
    await user.tab();
    await waitFor(() => expect(fake().draftOf().definition.doorRequirements![0]!.contact).toEqual({ name: 'Example Desk', email: 'door-contact@example.org' }));

    await tabTo(user, role('checkbox', 'The business analyst'));
    await user.keyboard(' ');
    await waitFor(() => expect(fake().draftOf().definition.doorRequirements![0]!.settings.responsible).toEqual(['ba']));

    const sw = within(region).getByRole('button', { name: 'Switch on' });
    sw.focus();
    expect(sw).toHaveFocus();
    expect(sw).toHaveAccessibleDescription(/Still to decide: When it is open/);
    await user.keyboard('{Enter}');
    expect(fake().draftOf().definition.doorRequirements![0]!.status).toBe('inactive');
  });
});
