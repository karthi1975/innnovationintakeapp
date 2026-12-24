/**
 * Renders the real routes (frame included) in a data router, with the query client, theme and, optionally,
 * an AI client and short autosave waits. Data routers are needed because the form uses `useBlocker`.
 */
import { FluentProvider } from '@fluentui/react-components';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, type RenderResult } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { KeepFocusToolsAlive } from '../components/common/AppDialog.tsx';
import { AiPollContext, AiPrefillClientContext } from '../hooks/queries/useAiPrefill.ts';
import { AutosaveTimingContext } from '../hooks/useAutosave.ts';
import { routes } from '../router/routes.tsx';
import type { AiPrefillClient } from '../services/aiService.ts';
import { httpAiPrefillClient } from '../services/aiService.ts';
import { utahHealthTheme } from '../theme/utahHealthTheme.ts';

export interface RenderedApp extends RenderResult {
  router: ReturnType<typeof createMemoryRouter>;
  client: QueryClient;
}

export function renderApp(
  route: string,
  {
    ai = httpAiPrefillClient,
    debounceMs = 5,
    retryDelaysMs = [5, 5, 5],
    keepFocusTools = false,
  }: {
    ai?: AiPrefillClient;
    debounceMs?: number;
    retryDelaysMs?: readonly number[];
    /**
     * Mounts `KeepFocusToolsAlive` as the real app does. Off by default on purpose: in jsdom it makes Tabster stall Tab
     * (about ten keyboard tests fail; the same component is fine in real Chrome, where Tab and Shift+Tab walk every stop
     * with and without it). Turn it on only where the F6 symptom matters: a dialog closes and the page must be readable again.
     */
    keepFocusTools?: boolean;
  } = {},
): RenderedApp {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter(routes, { initialEntries: [route] });
  const result = render(
    <QueryClientProvider client={client}>
      <FluentProvider theme={utahHealthTheme}>
        <AutosaveTimingContext.Provider value={{ debounceMs, retryDelaysMs }}>
          <AiPrefillClientContext.Provider value={ai}>
            <AiPollContext.Provider value={10}>
              {keepFocusTools ? <KeepFocusToolsAlive /> : null}
              <RouterProvider router={router} />
            </AiPollContext.Provider>
          </AiPrefillClientContext.Provider>
        </AutosaveTimingContext.Provider>
      </FluentProvider>
    </QueryClientProvider>,
  );
  return Object.assign(result, { router, client });
}
