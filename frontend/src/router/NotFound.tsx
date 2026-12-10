import { Link } from 'react-router';
import { AppMessageBar } from '../components/common/index.ts';
import { usePageTitle } from '../components/layout/usePageTitle.ts';

export function NotFound() {
  usePageTitle('Page not found');
  return (
    <AppMessageBar intent="warning" title="We could not find that page.">
      Check the address, or <Link to="/">go to the start page</Link>.
    </AppMessageBar>
  );
}
