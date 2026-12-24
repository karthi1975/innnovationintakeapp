/**
 * W17: one render error no longer blanks the page. Each test failed before the fix.
 */
import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppErrorBoundary } from '../providers/AppErrorBoundary.tsx';
import { FakeSubmissionApi } from '../test/fakeSubmissionApi.ts';
import { renderApp } from '../test/renderApp.tsx';

vi.mock('../pages/Home/index.ts', () => ({
  Home: () => {
    throw new Error('boom in Home');
  },
}));

let fake: FakeSubmissionApi;
let spy: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  fake = new FakeSubmissionApi();
  fake.install();
  spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  fake.uninstall();
  spy.mockRestore();
});

describe('a page that fails while drawing', () => {
  it('says so in plain words inside the app frame, with a way back', async () => {
    renderApp('/home');
    expect(await screen.findByText('Something went wrong on this page.')).toBeInTheDocument();
    expect(screen.queryByText(/boom in Home/)).toBeNull();
    // The frame (navigation, banner) is still there, and the way back works.
    const nav = screen.getByRole('navigation');
    expect(nav).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to the start page' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('button', { name: 'Reload this page' })).toBeInTheDocument();
  });
});

describe('AppErrorBoundary', () => {
  it('shows words and a way back instead of a blank screen when something outside a page fails', () => {
    const Bad = () => {
      throw new Error('boom in providers');
    };
    render(
      <AppErrorBoundary>
        <Bad />
      </AppErrorBoundary>,
    );
    expect(screen.getByRole('heading', { name: 'Something went wrong.' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to the start page' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('button', { name: 'Reload this page' })).toBeInTheDocument();
    expect(screen.queryByText(/boom in providers/)).toBeNull();
  });

  it('renders its children when nothing fails', () => {
    render(
      <AppErrorBoundary>
        <p>fine</p>
      </AppErrorBoundary>,
    );
    expect(screen.getByText('fine')).toBeInTheDocument();
  });
});
