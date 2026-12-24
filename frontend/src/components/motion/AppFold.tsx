/**
 * AppFold: opens and closes in place (moments 5, 7 and 8). Height and opacity only, on Fluent's `createPresenceComponent`.
 * - `keepMounted`: the content stays in the page when closed (hidden), so a text box inside keeps what was typed.
 * - Without it the content is removed when closed.
 * - `appear`: the first draw also opens (the done note); without it a part that starts open is simply open.
 * The element is a plain block: give `className` nothing that sets `display`, or the closed fold is not hidden.
 * Fluent leaves each finished animation on the element (it holds the last frame), so a page would never be free of animations.
 * Each one is cancelled as soon as it ends, the final state being the element's own. With reduced motion no animation is made at all.
 */
import { createPresenceComponent } from '@fluentui/react-components';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { curve, duration } from '../../theme/motion.ts';
import { useReducedMotion } from './useReducedMotion.ts';

export type FoldMoment = 'fold' | 'line' | 'note';
const TIMES: Record<FoldMoment, { open: number; close: number }> = {
  fold: { open: duration.fold, close: duration.foldClose },
  line: { open: duration.line, close: duration.lineClose },
  note: { open: duration.note, close: duration.noteClose },
};

const FoldMotion = createPresenceComponent<{ open: number; close: number }>(({ element, open, close }) => {
  const full = `${element.scrollHeight}px`;
  const shut = { height: '0', opacity: 0, overflow: 'hidden' };
  const wide = { height: full, opacity: 1, overflow: 'hidden' };
  return {
    enter: { keyframes: [shut, wide], duration: open, easing: curve.enter },
    exit: { keyframes: [wide, shut], duration: close, easing: curve.leave },
  };
});

const HIDDEN = { display: 'none' } as const;

export interface AppFoldProps {
  open: boolean;
  keepMounted?: boolean | undefined;
  appear?: boolean | undefined;
  moment?: FoldMoment | undefined;
  className?: string | undefined;
  id?: string | undefined;
  children: ReactNode;
}

export function AppFold({ open, keepMounted = false, appear = false, moment = 'fold', className, id, children }: AppFoldProps) {
  const reduced = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  const [closed, setClosed] = useState(!open);
  if (open && closed) setClosed(false);

  // The first draw is not a movement: whatever Fluent held for it is let go once its own effects have run.
  useLayoutEffect(() => {
    if (!first.current) return;
    first.current = false;
    if (!appear) ref.current?.getAnimations?.().forEach((a) => a.cancel());
  }, [appear]);

  if (reduced) {
    if (!open && !keepMounted) return null;
    return (
      <div id={id} className={className} hidden={!open} style={open ? undefined : HIDDEN}>
        {children}
      </div>
    );
  }
  const times = TIMES[moment];
  return (
    <FoldMotion
      visible={open}
      appear={appear}
      unmountOnExit={!keepMounted}
      open={times.open}
      close={times.close}
      onMotionFinish={(_, { direction }) => {
        const el = ref.current;
        if (!el) return;
        if (direction === 'exit') {
          if (!keepMounted) return;
          el.hidden = true;
          el.style.display = 'none';
          setClosed(true);
        }
        el.getAnimations?.().forEach((a) => a.cancel());
      }}
    >
      <div ref={ref} id={id} className={className} hidden={closed && !open} style={closed && !open ? HIDDEN : undefined}>
        {children}
      </div>
    </FoldMotion>
  );
}
