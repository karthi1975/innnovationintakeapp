import { Dialog, useFocusableGroup, type DialogProps } from '@fluentui/react-components';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { useSessionBehind } from '../../hooks/useAutosaveSession.ts';

/**
 * The browser's focus-tool instance (Fluent's tabster) is shared and torn down when its last user unmounts. A dialog that
 * closes while it is the only user leaves the page behind it `aria-hidden` for good (screen readers see an empty page). Keeping
 * one user mounted for the life of the app, as `AppProviders` does with this, stops that.
 */
export function KeepFocusToolsAlive() {
  useFocusableGroup();
  return null;
}

function giveFocusBack(opener: Element | null): void {
  const now = document.activeElement;
  if (now !== null && now !== document.body) return;
  if (opener instanceof HTMLElement && opener !== document.body && opener.isConnected) {
    opener.focus();
    return;
  }
  // The button that opened the dialog is gone (the action it started changed the page): the cursor goes to the page heading,
  // where the person reads what happened, and not to the top of the document.
  const heading = document.querySelector<HTMLElement>('main h1, h1');
  if (!heading) return;
  if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
  heading.focus();
}

/**
 * Tries when the dialog has finished closing, and once more after the page had time to change (a refetch that removes the opener).
 * Nothing happens once the person has done anything since the dialog closed (clicked, typed, scrolled, moved the cursor): their
 * place is theirs.
 */
function giveFocusBackSoon(opener: Element | null): void {
  const timers: number[] = [];
  const events = ['pointerdown', 'keydown', 'wheel', 'scroll', 'touchstart'] as const;
  const stop = (): void => {
    for (const t of timers) window.clearTimeout(t);
    for (const e of events) document.removeEventListener(e, stop, true);
  };
  for (const e of events) document.addEventListener(e, stop, { capture: true, passive: true });
  const attempt = (last: boolean): void => {
    giveFocusBack(opener);
    if (last) stop();
  };
  timers.push(window.setTimeout(() => attempt(false), 350), window.setTimeout(() => attempt(true), 1500));
}

/**
 * The one dialog wrapper of the app. It is Fluent's `Dialog`, with two additions:
 *  - it is closed while the session has ended and the app waits hidden behind the sign-in page: an open modal keeps a focus
 *    trap and hides the page behind it from screen readers even when it is not drawn, so it must close for real. Whatever state
 *    its owner holds (a typed reason) is kept, and it opens again when the person is back;
 *  - when it closes (or its owner removes it), the cursor goes back to what had it when the dialog appeared, so a keyboard
 *    user is not left at the top of the page.
 */
export function AppDialog({ open, ...rest }: DialogProps) {
  const behind = useSessionBehind();
  const shown = open === true && !behind;
  const opener = useRef<Element | null>(null);
  const heldBehind = useRef(false);
  // What had the cursor when the dialog appeared (before the dialog takes it). Coming back after the session ended keeps the first one.
  useLayoutEffect(() => {
    if (open === true && behind) heldBehind.current = true;
    if (!shown) return;
    if (!heldBehind.current) opener.current = document.activeElement;
    heldBehind.current = false;
  }, [open, shown, behind]);
  const wasShown = useRef(shown);

  useEffect(() => {
    // Closed for real while the app is in use: wait for the exit to finish, then hand the cursor back.
    const closedNow = wasShown.current && !shown && !behind;
    wasShown.current = shown;
    if (!closedNow) return undefined;
    giveFocusBackSoon(opener.current);
    return undefined;
  }, [shown, behind]);

  // The owner removed the dialog while it was open (the usual way these dialogs end).
  useEffect(
    () => () => {
      if (wasShown.current) giveFocusBackSoon(opener.current);
    },
    [],
  );

  return <Dialog {...rest} open={shown} />;
}
