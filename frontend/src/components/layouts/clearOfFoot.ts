/**
 * Keeps what has the cursor clear of a foot that stays at the bottom of the window (`PartsFoot`), and of the header at the top. A browser does
 * not scroll to a box that is already inside the window, and the foot may lie over it there; this does, by the room the style asks for.
 * Not for a mouse press: the thing pressed was in sight, and must not move away before the button is let go.
 */
import type { GriffelStyle } from '@fluentui/react-components';
import { useRef, type FocusEvent } from 'react';
import { density, media } from '../../theme/density.ts';

export const clearOfFootStyle: GriffelStyle = {
  '& :is(input, textarea, button, summary, a)': { scrollMarginTop: density.stickyTop, [media.twoPane]: { scrollMarginBottom: `calc(${density.size.header} * 2)` } },
};

export function useClearOfFoot(): { onFocus: (e: FocusEvent<HTMLElement>) => void; onMouseDown: () => void } {
  const pressing = useRef(false);
  return {
    onFocus: (e) => {
      if (!pressing.current) e.target.scrollIntoView?.({ block: 'nearest' });
    },
    onMouseDown: () => {
      pressing.current = true;
      setTimeout(() => {
        pressing.current = false;
      }, 0);
    },
  };
}
