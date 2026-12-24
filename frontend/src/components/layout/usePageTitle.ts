import { useEffect } from 'react';
import { platformDocumentTitle } from '@platform';

/**
 * The name of a page for the browser tab.
 *  - a string: the page's own name ("Work queue"). It must not hold text a person typed.
 *  - `{ request, page }`: a request named by its NUMBER and the kind of page ("ITR-2026-0004 Security review"), never by its title: a tab
 *    title stays in the browser's history. `request` is undefined for a draft that has no number yet.
 */
export type PageTitle = string | { request: string | undefined; page: string };

const wordsOf = (title: PageTitle): string => (typeof title === 'string' ? title : title.request === undefined ? title.page : `${title.request} ${title.page}`);

/** Sets the browser tab title through the platform ("[MOCK] ..." on a local run). The difference comes first, the product last. */
export function usePageTitle(title: PageTitle): void {
  const words = wordsOf(title);
  useEffect(() => {
    document.title = platformDocumentTitle(`${words} · Innovation Intake`);
  }, [words]);
}
