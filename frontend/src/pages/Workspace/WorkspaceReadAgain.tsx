/**
 * WorkspaceReadAgain: the Reload after a lost answer, for the coordinator's page. It reads the request and its workspace (if that cannot be
 * done the doubt stays); the page then starts again from what was read (the server's version, steps and stage), the words typed kept.
 */
import { useMemo, type ReactNode } from 'react';
import { ReadAgainProvider } from '../../components/reviewer/ReadAgainProvider.tsx';
import type { StepWords } from '../../components/reviewer/index.ts';
import { WORKSPACE_SUBMISSION_KEY, WORKSPACE_VIEW_KEY } from '../../hooks/queries/useWorkspace.ts';

export function WorkspaceReadAgain({ id, words, onReload, children }: { id: string; words: StepWords<never> | StepWords; onReload: () => void; children: ReactNode }) {
  const keys = useMemo(() => [WORKSPACE_VIEW_KEY(id), WORKSPACE_SUBMISSION_KEY(id)], [id]);
  return (
    <ReadAgainProvider
      keys={keys}
      after={() => {
        words.markReload();
        onReload();
      }}
    >
      {children}
    </ReadAgainProvider>
  );
}
