/**
 * SaveProblems: what the person needs to know when saving is not going well, in words, each with the next
 * step (Perceptibility, Learned helplessness). Shown by every screen that autosaves.
 */
import type { useAutosave } from '../../hooks/useAutosave.ts';
import { AppMessageBar } from '../common/index.ts';

export function SaveProblems({ auto }: { auto: Pick<ReturnType<typeof useAutosave>, 'status' | 'problem'> }) {
  const { status } = auto;
  if (status.kind === 'retrying') {
    return (
      <AppMessageBar intent="warning" title="Your last answer is not saved yet.">
        Keep this page open. We are trying again. If you close or reload this page, that answer will be lost. This site does not keep unsaved answers on your computer.
      </AppMessageBar>
    );
  }
  if (status.kind === 'failed') {
    return (
      <AppMessageBar intent="error" title={`Not saved. ${auto.problem ?? 'We could not reach the server.'}`}>
        Your answer is still in the box. Check your connection, then use Try again. Keep this page open if you want to keep the answer.
      </AppMessageBar>
    );
  }
  return null;
}
