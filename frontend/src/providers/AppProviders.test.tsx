/**
 * The app keeps one user of Fluent's focus tools mounted for its whole life, so a dialog closing never leaves the page
 * `aria-hidden` (F6). jsdom cannot show the attribute, so this checks the component is there.
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AppProviders } from './AppProviders.tsx';

vi.mock('../components/common/AppDialog.tsx', () => ({ KeepFocusToolsAlive: () => <i data-testid="keep-focus-tools" /> }));

describe('AppProviders', () => {
  it('mounts KeepFocusToolsAlive', () => {
    render(
      <AppProviders>
        <p>app</p>
      </AppProviders>,
    );
    expect(screen.getByTestId('keep-focus-tools')).toBeInTheDocument();
  });
});
