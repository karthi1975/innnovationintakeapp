/** Keyboard only (Equity, Flexibility): open the Innovation draft, pick a question, add a show/hide rule, see it in the preview, check, publish. */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { installFakeAdmin } from '../../test/adminHarness.tsx';
import { renderApp } from '../../test/renderApp.tsx';

const { fake } = installFakeAdmin();
type User = ReturnType<typeof userEvent.setup>;
type Find = () => HTMLElement | undefined;

async function tabTo(user: User, find: Find, max = 200): Promise<HTMLElement> {
  for (let i = 0; i < max; i += 1) {
    await user.tab();
    const target = find();
    if (target && document.activeElement === target) return target;
  }
  throw new Error(`Tab never reached the element; stopped on <${document.activeElement?.tagName}> "${document.activeElement?.textContent?.slice(0, 40)}"`);
}
const role =
  (r: Parameters<typeof screen.queryByRole>[0], name: string | RegExp): Find =>
  () =>
    screen.queryByRole(r, { name }) ?? undefined;
const press = async (user: User, find: Find): Promise<void> => {
  await tabTo(user, find);
  await user.keyboard('{Enter}');
};

describe('Keyboard only: the administrator publishes a new rule', () => {
  it('start the draft, select a question, add a show/hide rule, see the preview follow, check, publish', async () => {
    const user = userEvent.setup();
    renderApp('/admin');
    await screen.findByRole('list', { name: 'Request types' });

    // catalog -> editor (no draft yet: start one)
    await press(user, role('link', 'Edit Innovation'));
    await press(user, role('button', 'Start a draft'));
    await screen.findByRole('navigation', { name: 'Areas of the definition' });

    // select a question from the list (the groups of the outline start closed: open the questions first)
    await press(user, role('button', /^Questions \(/));
    await press(user, role('button', /^Does it touch patient data\?/));
    const region = await screen.findByRole('region', { name: 'Editor' });
    expect(within(region).getByRole('heading', { name: 'Does it touch patient data?' })).toBeInTheDocument();

    // add a rule with the keyboard: Space/Enter on buttons, arrow keys in lists
    const builder = within(region).getByRole('group', { name: 'Show or hide this question' });
    await press(user, () => within(builder).queryByRole('button', { name: 'Add a condition' }) ?? undefined);
    const q = await tabTo(user, () => within(builder).queryByRole('combobox', { name: 'Question' }) ?? undefined);
    await user.selectOptions(q, 'q.flag');
    const how = await tabTo(user, () => within(builder).queryByRole('combobox', { name: 'How to compare' }) ?? undefined);
    await user.selectOptions(how, 'yes');
    await waitFor(() => expect(fake().edits()).toHaveLength(1));
    expect(fake().edits()[0]?.edit).toMatchObject({ op: 'setVisibleWhen', questionId: 'q.fact' });

    // the preview follows
    const preview = screen.getByRole('tabpanel', { name: /^Preview/ });
    await waitFor(() => expect(within(preview).queryByRole('radiogroup', { name: /Does it touch patient data/ })).toBeNull());

    // checks, with the arrow keys in the tab list
    await tabTo(user, role('tab', /^Preview/));
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: /^Checks/ })).toHaveAttribute('aria-selected', 'true');
    expect(within(screen.getByRole('tabpanel', { name: /^Checks/ })).getByRole('status')).toHaveTextContent(/No problems found/);

    // publish
    await press(user, role('button', 'Publish…'));
    // The plan opens in place at the foot, with no dialog to trap focus: the next Tab stops reach its button.
    await press(user, role('button', 'Publish Innovation version 2'));
    expect(await screen.findByText(/Published Innovation version 2\./)).toBeInTheDocument();
    expect(fake().versions.get('innovation')).toHaveLength(2);
  });
});
