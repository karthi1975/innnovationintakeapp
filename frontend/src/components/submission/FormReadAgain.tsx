/**
 * FormReadAgain: the page of a form that ends in `useSend`. While it is not known whether something was taken, nothing else is written from it,
 * and Reload reads this request and the person's own list. Put it around the component that calls `useSend`, and keep `useSend`'s `onRead` in
 * `onReadRef`: it runs once they were read, before the doubt ends, also when the form has left the page because the request moved on.
 */
import { useMemo, type ReactNode, type RefObject } from 'react';
import { MY_SUBMISSIONS_QUERY_KEY, SUBMISSION_QUERY_KEY } from '../../hooks/queries/useSubmissions.ts';
import { ReadAgainProvider } from '../reviewer/ReadAgainProvider.tsx';

export function FormReadAgain({ id, onReadRef, children }: { id: string; onReadRef: RefObject<() => void>; children: ReactNode }) {
  const keys = useMemo(() => [SUBMISSION_QUERY_KEY(id), MY_SUBMISSIONS_QUERY_KEY], [id]);
  return (
    <ReadAgainProvider keys={keys} after={() => onReadRef.current()}>
      {children}
    </ReadAgainProvider>
  );
}
