/** The plain page for someone who may not open a staff screen: no broken layout, no detail, a way home. */
import { AppLink, AppMessageBar } from '../common/index.ts';
import { usePageTitle } from '../layout/usePageTitle.ts';

export function NotAvailable() {
  usePageTitle('Not available');
  return (
    <AppMessageBar intent="info" title="This page is not available to you.">
      <AppLink to="/">Go to your start page</AppLink>
    </AppMessageBar>
  );
}
