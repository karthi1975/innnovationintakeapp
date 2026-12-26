/**
 * useKeepWhenClosed: for a page that stays drawn when its request can no longer be edited (sent from another tab, withdrawn). At that moment what
 * was typed and not saved is kept, once, for `UnsentWords` to show. A form that leaves the page does the same in `useSend`.
 */
import type { SubmitterView } from '@intake/shared/policy/project';
import { useQueryClient } from '@tanstack/react-query';
import { useLayoutEffect, useRef } from 'react';
import type { useAutosave } from '../../hooks/useAutosave.ts';
import { keepUnsentWords } from './unsentWords.ts';
import { wordsNotSent } from './whatHappened.ts';

export function useKeepWhenClosed(
  open: boolean,
  view: SubmitterView,
  auto: Pick<ReturnType<typeof useAutosave>, 'unsavedAnswers'>,
  questions: Parameters<typeof wordsNotSent>[2],
): void {
  const qc = useQueryClient();
  const wasOpen = useRef(open);
  useLayoutEffect(() => {
    if (wasOpen.current && !open) keepUnsentWords(qc, view.id, wordsNotSent(auto.unsavedAnswers(), view, questions), 'saved');
    wasOpen.current = open;
  });
}
