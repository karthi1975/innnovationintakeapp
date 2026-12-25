/**
 * useHoldWords: a panel with words in a box that are not sent yet tells the page's word store, each time it draws, so that a page rebuilt by a
 * step that was taken can show them to be copied ("Your words") instead of losing them. `read` gives the text now ('' when there is none, or
 * when it is being sent); it runs in the effect, so it may read refs.
 */
import { useEffect } from 'react';
import { useStepWords } from './stepWords.ts';

export function useHoldWords(key: string, read: () => string): void {
  const words = useStepWords();
  useEffect(() => {
    words?.hold(key, read());
  });
}
