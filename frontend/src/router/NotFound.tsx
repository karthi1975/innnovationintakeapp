import { PlainPage } from '../components/reviewer/PlainPage.tsx';

/** An address the app does not have. */
export function NotFound() {
  return <PlainPage tabTitle="Page not found" title="We could not find that page" line="The address may be wrong." />;
}
