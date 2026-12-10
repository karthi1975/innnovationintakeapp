import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { AppShell } from './AppShell.tsx';

const nav = [
  { to: '/', label: 'Home' },
  { to: '/gallery', label: 'Design gallery' },
];

describe('AppShell', () => {
  it('has a skip link, a banner slot above the header, a labelled nav and a main landmark', () => {
    renderWithProviders(
      <AppShell banner={<div>MOCK MODE test banner</div>} nav={nav} user={{ name: 'Ana Shah', roleLabel: 'BA' }} status={<span>Saved 10:42</span>}>
        <h1>Page</h1>
      </AppShell>,
    );
    expect(screen.getByRole('link', { name: 'Skip to main content' })).toHaveAttribute('href', '#main-content');
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main-content');
    const header = screen.getByRole('banner');
    expect(within(header).getByText('Innovation Intake')).toBeInTheDocument();
    expect(within(header).getByText('Saved 10:42')).toBeInTheDocument();
    expect(within(header).getByRole('img', { name: 'University of Utah Health' })).toBeInTheDocument();
    expect(within(header).getByText('Ana Shah')).toBeInTheDocument();
    expect(within(header).getByText('BA')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument();
    const banner = screen.getByText('MOCK MODE test banner');
    expect(banner.compareDocumentPosition(header) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('marks the current page in the nav', () => {
    renderWithProviders(<AppShell nav={nav}><p>x</p></AppShell>, { route: '/gallery' });
    expect(screen.getByRole('link', { name: 'Design gallery' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');
  });
});
