import { useRouteError } from 'react-router';
import { AppButton, AppLink, AppMessageBar } from '../components/common/index.ts';
import { usePageTitle } from '../components/layout/usePageTitle.ts';

/**
 * What a page shows when it fails while drawing (W17): in plain words, inside the app frame so the navigation stays,
 * with a way back. The error itself is for the developer console, not for the person.
 */
export function RouteError() {
  const error = useRouteError();
  usePageTitle('Something went wrong');
  console.error(error);
  return (
    <div role="alert">
      <AppMessageBar intent="error" title="Something went wrong on this page.">
        Everything that was already saved is safe. Words you typed in the last few moments may not be.{' '}
        <AppLink to="/">Back to the start page</AppLink>{' '}
        <AppButton variant="secondary" onClick={() => window.location.reload()}>
          Reload this page
        </AppButton>
      </AppMessageBar>
    </div>
  );
}
