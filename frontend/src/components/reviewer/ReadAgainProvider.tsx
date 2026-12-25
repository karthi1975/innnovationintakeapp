/**
 * ReadAgainProvider: gives the steps below it the way to read the page's data again, for a Reload after a lost answer (see `readFresh`).
 * `keys` names the queries the page cannot be trusted without; `after` runs once they were read (the coordinator's page starts again from the
 * fresh request, so its version is the server's).
 */
import { useQueryClient } from '@tanstack/react-query';
import { useMemo, type ReactNode } from 'react';
import { readFresh, ReadAgainContext, type ReadAgain } from './answerLost.ts';

export function ReadAgainProvider({ keys, after, children }: { keys?: readonly (readonly unknown[])[]; after?: () => void; children: ReactNode }) {
  const qc = useQueryClient();
  const read = useMemo<ReadAgain>(
    () => async () => {
      await readFresh(qc, keys);
      after?.();
      // The queries tell the page in the next turn: the doubt ends together with the fresh data being drawn, never before.
      await new Promise<void>((done) => setTimeout(done, 0));
    },
    [qc, keys, after],
  );
  return <ReadAgainContext.Provider value={read}>{children}</ReadAgainContext.Provider>;
}
