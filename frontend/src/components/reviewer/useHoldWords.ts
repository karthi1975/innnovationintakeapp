/**
 * useHoldWords: a panel with words in a box that are not sent yet tells the page's word store, each time it draws, so that a page rebuilt by a
 * step that was taken can show them to be copied ("Your words") instead of losing them. `read` gives the text now ('' when there is none, or
 * when it is being sent); it runs in the effect, so it may read refs. It returns `saved`, to be called when a save of the panel succeeded.
 */
import { useEffect, useState } from 'react';
import { useStepWords } from './stepWords.ts';

export function useHoldWords(key: string, read: () => string): { saved: () => void } {
  const words = useStepWords();
  const [owner] = useState(() => ({}));
  useEffect(() => {
    words?.hold(key, read(), owner);
  });
  // Told by the panel when a save of its own succeeded (also after the panel is gone): only then are its words taken out of the copy box.
  return { saved: () => words?.saved(key, owner) };
}
