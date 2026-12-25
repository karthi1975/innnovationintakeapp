import { FluentProvider } from '@fluentui/react-components';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, type RenderResult } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router';
import { KeepFocusToolsAlive } from '../components/common/AppDialog.tsx';
import { utahHealthTheme } from '../theme/utahHealthTheme.ts';
import { appMutationDefaults } from '../providers/queryDefaults.ts';

export function renderWithProviders(ui: ReactElement, { route = '/' }: { route?: string } = {}): RenderResult {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: appMutationDefaults } });
  return render(
    <QueryClientProvider client={client}>
      <FluentProvider theme={utahHealthTheme}>
        {/* As in AppProviders (see renderApp). */}
        <KeepFocusToolsAlive />
        <MemoryRouter initialEntries={[route]}>{ui}</MemoryRouter>
      </FluentProvider>
    </QueryClientProvider>,
  );
}
