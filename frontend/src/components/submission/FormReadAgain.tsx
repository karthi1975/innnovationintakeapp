/**
 * FormReadAgain: the page of a form that ends in `useSend`. While it is not known whether something was taken, nothing else is written from it,
 * and Reload reads this request and the person's own list. Put it around the component that calls `useSend`, and keep `useSend`'s `onRead` in
 * `onReadRef`: it runs once they were read, before the doubt ends, also when the form has left the page because the request moved on.
 * It also holds the form still from the press of Send until it is known what happened (every field below reads `FieldsReadOnlyContext`), and
 * shows the words that did not go with it. A doubt from another step (a lost save) does not hold the form.
 */
import { Fragment, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { MY_SUBMISSIONS_QUERY_KEY, SUBMISSION_QUERY_KEY } from '../../hooks/queries/useSubmissions.ts';
import { FieldsReadOnlyContext } from '../fields/readOnly.tsx';
import { ReadAgainProvider } from '../reviewer/ReadAgainProvider.tsx';
import { SendPageContext, type AskedAgain, type SendPage } from './sendPage.ts';
import { UnsentWords } from './UnsentWords.tsx';

export function FormReadAgain({ id, onReadRef, children }: { id: string; onReadRef: RefObject<() => void>; children: ReactNode }) {
  const keys = useMemo(() => [SUBMISSION_QUERY_KEY(id), MY_SUBMISSIONS_QUERY_KEY], [id]);
  const [held, setHeld] = useState(false);
  const [asked, setAsked] = useState<AskedAgain | null>(null);
  const [round, setRound] = useState(0);
  const sent = useRef(false);
  const page = useMemo<SendPage>(
    () => ({ setHeld, markSent: () => void (sent.current = true), wasSent: () => sent.current, asked, setAsked, startAgain: () => setRound((r) => r + 1) }),
    [asked],
  );
  return (
    <ReadAgainProvider keys={keys} after={() => onReadRef.current()}>
      <SendPageContext.Provider value={page}>
        <FieldsReadOnlyContext.Provider value={held}>
          <UnsentWords id={id} />
          <Fragment key={round}>{children}</Fragment>
        </FieldsReadOnlyContext.Provider>
      </SendPageContext.Provider>
    </ReadAgainProvider>
  );
}
