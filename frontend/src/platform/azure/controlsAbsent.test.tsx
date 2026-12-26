import { FluentProvider } from '@fluentui/react-components';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import { buildRoutes } from '../../router/routes.tsx';
import { utahHealthTheme } from '../../theme/utahHealthTheme.ts';
import * as azure from './index.ts';

describe('local test controls in a deployed build', () => {
  it('the azure platform exports PlatformTestControls = null', () => {
    expect(azure.PlatformTestControls).toBeNull();
  });

  it('/local/controls is Not found when the platform has no controls page', async () => {
    const router = createMemoryRouter(buildRoutes(azure.PlatformTestControls), { initialEntries: ['/local/controls'] });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <FluentProvider theme={utahHealthTheme}>
          <RouterProvider router={router} />
        </FluentProvider>
      </QueryClientProvider>,
    );
    expect(await screen.findByRole('heading', { name: 'We could not find that page' })).toBeInTheDocument();
  });
});
