import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { rulesFor } from '../../test/cssOf.ts';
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
    renderWithProviders(
      <AppShell nav={nav}>
        <p>x</p>
      </AppShell>,
      { route: '/gallery' },
    );
    expect(screen.getByRole('link', { name: 'Design gallery' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');
  });

  it('gives a wrapped header room above the logo at the narrow width only, and none at the bottom edge where the current-page line sits', () => {
    renderWithProviders(
      <AppShell nav={nav} user={{ name: 'Ana Shah', roleLabel: 'BA' }}>
        <h1>Page</h1>
      </AppShell>,
    );
    const inner = screen.getByRole('img', { name: 'University of Utah Health' }).parentElement!.parentElement!;
    const rules = rulesFor(inner);
    const top = rules.filter((r) => /padding-top: (?!0)/.test(r.css));
    expect(top.length).toBeGreaterThan(0);
    expect(top.every((r) => /max-width:\s*719px/.test(r.media))).toBe(true);
    expect(rules.some((r) => /padding-bottom: (?!0)/.test(r.css))).toBe(false);
  });

  it('shows the tools it is given in the header, before the person, and draws nothing for them when there are none', () => {
    const { unmount } = renderWithProviders(
      <AppShell nav={nav} user={{ name: 'Ana Shah', roleLabel: 'BA' }} tools={<button type="button">Find a request or page</button>}>
        <h1>Page</h1>
      </AppShell>,
    );
    const header = screen.getByRole('banner');
    const tool = within(header).getByRole('button', { name: 'Find a request or page' });
    expect(tool.compareDocumentPosition(within(header).getByText('Ana Shah')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    unmount();
    renderWithProviders(
      <AppShell nav={nav} user={{ name: 'Ana Shah', roleLabel: 'BA' }}>
        <h1>Page</h1>
      </AppShell>,
    );
    expect(within(screen.getByRole('banner')).queryByRole('button')).toBeNull();
  });
});
