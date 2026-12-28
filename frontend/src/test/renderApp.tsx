/**
 * Renders the real routes (frame included) in a data router, with the query client, theme and, optionally,
 * an AI client and short autosave waits. Data routers are needed because the form uses `useBlocker`.
 */
import { FluentProvider } from '@fluentui/react-components';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, type RenderResult } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { FollowContext } from '../hooks/queries/useFollowedSubmission.ts';
import { KeepFocusToolsAlive } from '../components/common/AppDialog.tsx';
import { AiPollContext, AiPrefillClientContext } from '../hooks/queries/useAiPrefill.ts';
import { AutosaveTimingContext } from '../hooks/useAutosave.ts';
import { routes } from '../router/routes.tsx';
import type { AiPrefillClient } from '../services/aiService.ts';
import { httpAiPrefillClient } from '../services/aiService.ts';
import { utahHealthTheme } from '../theme/utahHealthTheme.ts';
import { appMutationDefaults } from '../providers/queryDefaults.ts';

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
    follow,
  }: {
    ai?: AiPrefillClient;
    debounceMs?: number;
    retryDelaysMs?: readonly number[];
    /** How the Sent page reads the request again. Default: as in the app, too slow for most tests to see. */
    follow?: { everyMs: number; reads: number };
  } = {},
): RenderedApp {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: appMutationDefaults } });
  const router = createMemoryRouter(routes, { initialEntries: [route] });
  const result = render(
    <QueryClientProvider client={client}>
      <FluentProvider theme={utahHealthTheme}>
        <AutosaveTimingContext.Provider value={{ debounceMs, retryDelaysMs }}>
          <AiPrefillClientContext.Provider value={ai}>
            <AiPollContext.Provider value={10}>
              {/* As in AppProviders. Without it a page can stay aria-hidden after its dialog closes, if the closing is slow. */}
              <KeepFocusToolsAlive />
              {follow ? (
                <FollowContext.Provider value={follow}>
                  <RouterProvider router={router} />
                </FollowContext.Provider>
              ) : (
                <RouterProvider router={router} />
              )}
            </AiPollContext.Provider>
          </AiPrefillClientContext.Provider>
        </AutosaveTimingContext.Provider>
      </FluentProvider>
    </QueryClientProvider>,
  );
  return Object.assign(result, { router, client });
}
