/**
 * WorkspaceReadAgain: the Reload after a lost answer, for the coordinator's page. It reads the request and its workspace (if that cannot be
 * done the doubt stays); the page is NOT rebuilt (what is typed on it stays); a stage that changed rebuilds it by its own key.
 */
import { useMemo, type ReactNode } from 'react';
import { ReadAgainProvider } from '../../components/reviewer/ReadAgainProvider.tsx';
import type { StepWords } from '../../components/reviewer/index.ts';
import { WORKSPACE_SUBMISSION_KEY, WORKSPACE_VIEW_KEY } from '../../hooks/queries/useWorkspace.ts';

export function WorkspaceReadAgain({ id, words, children }: { id: string; words: StepWords<never> | StepWords; children: ReactNode }) {
  const keys = useMemo(() => [WORKSPACE_VIEW_KEY(id), WORKSPACE_SUBMISSION_KEY(id)], [id]);
  return (
    <ReadAgainProvider
      keys={keys}
      after={() => {
        words.markReload(); // the page is NOT rebuilt by this Reload: what is typed on it stays where it is (a changed stage rebuilds it by its own key)
      }}
    >
      {children}
    </ReadAgainProvider>
  );
}
