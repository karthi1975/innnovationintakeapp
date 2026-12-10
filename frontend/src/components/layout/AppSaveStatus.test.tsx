import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { AppSaveStatus } from './AppSaveStatus.tsx';

describe('AppSaveStatus (Perceptibility)', () => {
  it('says Saving in text', () => {
    renderWithProviders(<AppSaveStatus status={{ kind: 'saving' }} />);
    expect(screen.getByRole('status')).toHaveTextContent('Saving…');
  });

  it('says Saved with the time in text, in a polite live region', () => {
    renderWithProviders(<AppSaveStatus status={{ kind: 'saved', at: '10:42' }} />);
    const region = screen.getByRole('status');
    expect(region).toHaveTextContent('Saved 10:42');
    expect(region).toHaveAttribute('aria-live', 'polite');
  });

  it('says Not saved, trying again, with the attempt count, as an alert', () => {
    renderWithProviders(<AppSaveStatus status={{ kind: 'retrying', attempt: 2, of: 5 }} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Not saved. Trying again… (2 of 5)');
  });

  it('when retries stop, says Not saved and offers Try again', async () => {
    const onRetry = vi.fn();
    renderWithProviders(<AppSaveStatus status={{ kind: 'failed' }} onRetry={onRetry} />);
    expect(screen.getByRole('alert')).toHaveTextContent(/^Not saved\./);
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
});
