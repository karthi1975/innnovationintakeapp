import { FluentProvider } from '@fluentui/react-components';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, type RenderResult } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router';
import { AiPollContext } from '../hooks/queries/useAiPrefill.ts';
import { utahHealthTheme } from '../theme/utahHealthTheme.ts';
import { appMutationDefaults } from '../providers/queryDefaults.ts';

/** A component on its own, with a short AI poll wait. */
export function renderAi(ui: ReactElement): RenderResult {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: appMutationDefaults } });
  return render(
    <QueryClientProvider client={client}>
      <FluentProvider theme={utahHealthTheme}>
        <AiPollContext.Provider value={10}>
          <MemoryRouter>{ui}</MemoryRouter>
        </AiPollContext.Provider>
      </FluentProvider>
    </QueryClientProvider>,
  );
}
