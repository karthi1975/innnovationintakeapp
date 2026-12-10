import { useEffect } from 'react';
import { platformDocumentTitle } from '@platform';

/** Sets the browser tab title through the platform ("[MOCK] ..." on a local run). */
export function usePageTitle(title: string): void {
  useEffect(() => {
    document.title = platformDocumentTitle(`${title} · Innovation Intake`);
  }, [title]);
}
