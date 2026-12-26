import { PlainPage } from './PlainPage.tsx';

/** A page the person has no right to. The words are always the same, so they never say whether the thing asked for exists. */
export function NotAvailable() {
  return <PlainPage tabTitle="Not available" title="You cannot open this page" line="This page is not available to you." />;
}
