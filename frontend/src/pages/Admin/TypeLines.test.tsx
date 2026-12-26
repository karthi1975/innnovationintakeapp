/** Request types: one calm line per type, and nothing that makes a type inactive (S34, D-102). */
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, afterEach } from 'vitest';
import { axe } from 'vitest-axe';
import { installFakeAdmin, noContrast } from '../../test/adminHarness.tsx';
import { loseNextWrite } from '../../test/lostWrite.ts';
import { renderApp } from '../../test/renderApp.tsx';

const { fake } = installFakeAdmin();
let undoLoss: (() => void) | undefined;
afterEach(() => {
  undoLoss?.();
  undoLoss = undefined;
});

describe('Request types: a line each', () => {
  it('says the version and the number of changes in the draft, who last changed it, and has one way in', async () => {
    fake().openDraft('innovation', 'Bea Lin');
    fake().otherAdminEdit({ op: 'update', collection: 'question', id: 'q.name', set: { help: 'x' } }, 'Bea Lin');
    const { container } = renderApp('/admin');
    const list = await screen.findByRole('list', { name: 'Request types' });
    const inn = within(list).getByText('Innovation', { selector: 'p, p *' }).closest('li') as HTMLElement;
    expect(within(inn).getByText('INN')).toBeInTheDocument();
    expect(await within(inn).findByText('Version 1 is published. A draft has 1 change.')).toBeInTheDocument();
    expect(await within(inn).findByText('Last changed by Bea Lin')).toBeInTheDocument();
    expect(within(inn).getByRole('link', { name: 'Edit the draft: Innovation' })).toHaveAttribute('href', '/admin/types/innovation');
    expect(within(inn).getByText('Code locked: requests have been sent.')).toBeInTheDocument();
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });

  it('a type with no version yet says "Not ready yet."', async () => {
    renderApp('/admin');
    const list = await screen.findByRole('list', { name: 'Request types' });
    const legal = within(list).getByText('Legal', { selector: 'p, p *' }).closest('li') as HTMLElement;
    expect(within(legal).getByText('Not ready yet.')).toBeInTheDocument();
    expect(within(legal).getByText('The code can change until the first request is sent.')).toBeInTheDocument();
    // no open draft: the way in is "Edit", not "Edit the draft"
    expect(within(legal).getByRole('link', { name: 'Edit Legal' })).toHaveTextContent(/^Edit$/);
  });

  it('without an open draft the way in says Edit, and with one it says Edit the draft', async () => {
    renderApp('/admin');
    const list = await screen.findByRole('list', { name: 'Request types' });
    expect(within(list).getByRole('link', { name: 'Edit Innovation' })).toHaveTextContent(/^Edit$/);
    expect(within(list).queryByText('Edit the draft')).toBeNull();
  });

  it('has no way to make a request type inactive, and one main button', async () => {
    renderApp('/admin');
    await screen.findByRole('list', { name: 'Request types' });
    expect(screen.queryByRole('button', { name: /inactive|active/i })).toBeNull();
    expect(screen.getAllByRole('button').filter((b) => b.getAttribute('data-variant') === 'primary')).toHaveLength(1);
  });

  it('a new type whose answer was lost says it could not tell, not that it was not created', async () => {
    const user = userEvent.setup();
    renderApp('/admin');
    await screen.findByRole('list', { name: 'Request types' });
    await user.click(screen.getByRole('button', { name: 'New request type' }));
    await user.type(screen.getByRole('textbox', { name: /^Name/ }), 'Data request');
    await user.type(screen.getByRole('textbox', { name: /^Reference code/ }), 'dat');
    undoLoss = loseNextWrite(true);
    await user.click(screen.getByRole('button', { name: 'Create request type' }));
    expect(await screen.findByText('We could not tell whether it was done.')).toBeInTheDocument();
    expect(screen.queryByText('The request type was not created.')).toBeNull();
    expect(screen.getByRole('textbox', { name: /^Name/ })).toHaveValue('Data request');
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    expect(await screen.findByText('Data request', { selector: 'p, p *' })).toBeInTheDocument();
  });
});
