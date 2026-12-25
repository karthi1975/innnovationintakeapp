import { FluentProvider, makeStaticStyles } from '@fluentui/react-components';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { PlatformAuthGate } from '@platform';
import { KeepFocusToolsAlive } from '../components/common/AppDialog.tsx';
import { MotionStyles } from '../components/motion/index.ts';
import { ReadAgainProvider } from '../components/reviewer/ReadAgainProvider.tsx';
import { appMutationDefaults } from './queryDefaults.ts';
import { brand } from '../theme/colors.ts';
import { utahHealthTheme } from '../theme/utahHealthTheme.ts';

const useStaticStyles = makeStaticStyles({
  body: { margin: 0, backgroundColor: brand.background, fontFamily: brand.fontFamily },
});

/**
 * Provider order: QueryClient -> FluentProvider -> platform auth gate. This differs from the
 * stack default (auth before Fluent) because the mock sign-in screen is itself Fluent UI.
 * Never put a layout className on FluentProvider (it is copied onto every portal).
 */
export function AppProviders({ children }: { children: ReactNode }) {
  useStaticStyles();
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false }, mutations: appMutationDefaults } }));
  return (
    <QueryClientProvider client={client}>
      <FluentProvider theme={utahHealthTheme}>
        <KeepFocusToolsAlive />
        <MotionStyles />
        <PlatformAuthGate>
          <ReadAgainProvider>{children}</ReadAgainProvider>
        </PlatformAuthGate>
      </FluentProvider>
    </QueryClientProvider>
  );
}
