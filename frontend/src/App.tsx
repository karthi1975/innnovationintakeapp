import { useState } from 'react';
import { RouterProvider } from 'react-router';
import { AppErrorBoundary } from './providers/AppErrorBoundary.tsx';
import { AppProviders } from './providers/AppProviders.tsx';
import { createAppRouter } from './router/index.tsx';

export function App() {
  return (
    <AppErrorBoundary>
      <AppProviders>
        <AppRoutes />
      </AppProviders>
    </AppErrorBoundary>
  );
}

/**
 * The router lives inside the sign-in gate, so a new sign-in (another mock person) gets a router of its own that
 * starts at the address the page is on, instead of the last person's place in the app.
 */
function AppRoutes() {
  const [router] = useState(createAppRouter);
  return <RouterProvider router={router} />;
}
