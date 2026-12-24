/**
 * W17: the app as a whole is inside the last safety net, so a failure in the providers shows words, not a blank screen.
 */
import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App.tsx';

vi.mock('./providers/AppProviders.tsx', () => ({
  AppProviders: () => {
    throw new Error('boom in the providers');
  },
}));

let spy: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => spy.mockRestore());

describe('App', () => {
  it('shows "Something went wrong" with a way back when the providers fail', () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Something went wrong.' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to the start page' })).toHaveAttribute('href', '/');
  });
});
