/**
 * The heading of a review page while it reads: the number and title come from a list already in the query cache (the domain queue, the
 * work list), so the title is on screen in the first drawing, where the title that travelled from the row lands. Nothing is taken from the
 * address or from browser storage; with no list that holds the request, nothing is drawn (the page shows its spinner instead).
 * `line` takes the place of the due line while the page reads, so the heading has the height it will have and nothing below jumps when the
 * review arrives.
 * The tab names the request by its number and the kind of page, never by its title.
 */
import type { ReactNode } from 'react';
import { AppPageTitle } from '../../components/layout/AppPageTitle.tsx';
import { usePageTitle } from '../../components/layout/usePageTitle.ts';
import { useListedRequest } from '../../hooks/queries/useQueues.ts';
import { useBackToList } from '../../hooks/useBackToList.ts';
import { reviewScope } from '../../hooks/stepRecord.ts';

export function ListedReviewTitle({ id, domain, line }: { id: string; domain: string; line?: ReactNode }) {
  const listed = useListedRequest(id);
  const onClick = useBackToList(id, '/domains', reviewScope(domain));
  usePageTitle({ request: listed?.reference, page: 'Domain review' });
  if (!listed) return null;
  return <AppPageTitle title={listed.title} number={listed.reference} back={{ to: '/domains', label: 'Domain queue', onClick }} travelId={id} line={line} focus stay={false} />;
}
