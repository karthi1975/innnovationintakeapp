import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FakeSubmissionApi } from '../../test/fakeSubmissionApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

let fake: FakeSubmissionApi;
beforeEach(() => {
  fake = new FakeSubmissionApi();
  fake.install();
});
afterEach(() => fake.uninstall());

const mainNav = () => screen.findByRole('navigation', { name: 'Main' });

describe('RootLayout navigation (ARCH-approved-sponsors 3.6)', () => {
  it('shows "Sponsors" to an administrator, linking to /admin/sponsors', async () => {
    fake.me = { ...fake.me, roles: ['admin'] };
    renderApp('/home');
    const nav = await mainNav();
    expect(await within(nav).findByRole('link', { name: 'Sponsors' })).toHaveAttribute('href', '/admin/sponsors');
    expect(within(nav).getByRole('link', { name: 'Request types' })).toBeInTheDocument();
  });

  it('does not show "Sponsors" to a submitter or to intake staff', async () => {
    renderApp('/home');
    const nav = await mainNav();
    expect(within(nav).queryByRole('link', { name: 'Sponsors' })).toBeNull();
  });

  it('puts the find control in the header for intake staff and for a person who reviews a domain, and not for a requester', async () => {
    fake.me = { ...fake.me, roles: ['ba'] };
    const staff = renderApp('/home');
    expect(await screen.findByRole('button', { name: 'Find a request or page' })).toBeInTheDocument();
    staff.unmount();
    fake.me = { ...fake.me, roles: ['submitter'], domains: ['security'] } as typeof fake.me;
    const reviewer = renderApp('/home');
    expect(await screen.findByRole('button', { name: 'Find a request or page' })).toBeInTheDocument();
    reviewer.unmount();
    fake.me = { ...fake.me, roles: ['submitter'], domains: [] } as typeof fake.me;
    renderApp('/home');
    await mainNav();
    expect(screen.queryByRole('button', { name: 'Find a request or page' })).toBeNull();
  });
});
