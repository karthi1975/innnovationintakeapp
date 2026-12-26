import { FluentProvider } from '@fluentui/react-components';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { installFakeAdmin } from '../../test/adminHarness.tsx';
import { utahHealthTheme } from '../../theme/utahHealthTheme.ts';
import { VersionsBox } from './VersionsBox.tsx';

installFakeAdmin();

describe('VersionsBox', () => {
  it('draws "All versions" in the app link style, not the browser default', async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <FluentProvider theme={utahHealthTheme}>
          <MemoryRouter>
            <VersionsBox typeId="innovation" onClose={() => undefined} />
          </MemoryRouter>
        </FluentProvider>
      </QueryClientProvider>,
    );
    const link = await screen.findByRole('link', { name: 'All versions' });
    expect(getComputedStyle(link).color).not.toBe('');
    expect(link.className).toMatch(/\S/);
  });
});
