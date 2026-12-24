/**
 * The heading of a request's page while the page reads: the number and title come from a list already in the query cache (the work
 * list, a stage list, the domain queue), so the title is on screen in the first commit, where the title that travelled from the row
 * lands. Nothing is taken from the address or from browser storage; with no list that holds the request, nothing is drawn.
 * The tab names the request by its number and the kind of page, never by its title.
 */
import type { MouseEvent } from 'react';
import { AppPageTitle } from '../../components/layout/AppPageTitle.tsx';
import { usePageTitle } from '../../components/layout/usePageTitle.ts';
import { useListedRequest } from '../../hooks/queries/useQueues.ts';

export function ListedTitle({ id, page, back }: { id: string; page: string; back: { to: string; label: string; onClick?: ((e: MouseEvent<HTMLAnchorElement>) => void) | undefined } }) {
  const listed = useListedRequest(id);
  usePageTitle({ request: listed?.reference, page });
  if (!listed) return null;
  return <AppPageTitle title={listed.title} number={listed.reference} back={back} travelId={id} focus stay={false} />;
}
