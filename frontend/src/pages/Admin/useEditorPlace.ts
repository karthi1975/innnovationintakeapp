/**
 * Where the person is in the editor: the chosen item, the tab and the previewed page are in the address, so a link, Back and Forward work. Choosing an
 * item is a step in the browser's history; changing a tab is not. It also says what the middle pane shows, and looks after the keyboard's place.
 */
import type { Definition } from '@intake/shared/definitions/types';
import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useSearchParams } from 'react-router';
import { selectionFromParams, type Selection } from '../../components/admin/editorModel.ts';
import type { MiddleView } from '../../components/admin/EditorMiddle.tsx';
import { tabOpen } from '../../components/admin/EditorRail.tsx';
import { useBeforeBack } from '../../hooks/beforeBack.ts';
import { useMediaQuery } from '../../hooks/useMediaQuery.ts';
import { mediaQuery } from '../../theme/density.ts';

const keyOf = (s: Selection | null): string => (s ? `${s.area} ${s.id ?? ''}` : '');
/** How long to wait for an item to be drawn: about a second. */
const FRAMES = 60;

export function useEditorPlace(def: Definition, publishing: boolean) {
  const [params, setParams] = useSearchParams();
  const oneColumn = useMediaQuery(mediaQuery.oneColumn);
  const twoPanes = useMediaQuery(mediaQuery.twoOfThree) && !oneColumn;
  const selection = selectionFromParams(params);
  const itemKey = keyOf(selection);
  const editorRef = useRef<HTMLDivElement>(null);
  const publishRef = useRef<HTMLDivElement>(null);
  const versionsRef = useRef<HTMLDivElement>(null);

  // The middle pane: the form, or what was opened in its place. Another item always shows its form.
  const [asked, setAsked] = useState<MiddleView>('form');
  const [sideOpen, setSideOpen] = useState(false);
  const [reveal, setReveal] = useState(0);
  const [seenItem, setSeenItem] = useState(itemKey);
  const showForm = (): void => {
    setAsked('form');
    setSideOpen(false);
  };
  if (seenItem !== itemKey) {
    setSeenItem(itemKey);
    showForm();
  }
  const view: MiddleView = asked === 'publish' && !publishing ? 'form' : asked;

  // Closing a step or the versions gives the keyboard back to the button that opened it.
  const backTo = useRef<'publish' | 'versions' | null>(null);
  useEffect(() => {
    const to = backTo.current;
    if (view !== 'form' || to === null) return;
    backTo.current = null;
    (to === 'publish' ? publishRef : versionsRef).current?.querySelector('button')?.focus();
  }, [view]);

  // Back or a removed item can take away the control that had the keyboard: it goes to the editor, not to the top of the page.
  const shownItem = useRef(itemKey);
  useEffect(() => {
    if (shownItem.current === itemKey) return;
    shownItem.current = itemKey;
    if (document.activeElement === null || document.activeElement === document.body) editorRef.current?.focus({ preventScroll: true });
  }, [itemKey]);

  // A box sends its words when the person leaves it. The browser's Back, and an item that opens by itself once it is saved (a copy, a new question),
  // take the box away without that, so it is left first (before the page moves).
  const leaveBox = useCallback(() => {
    if (document.activeElement instanceof HTMLElement && editorRef.current?.contains(document.activeElement)) {
      const box = document.activeElement;
      // At once: whether words are kept is asked when the page is about to be left.
      flushSync(() => box.blur());
    }
  }, []);
  useBeforeBack(leaveBox);

  /** The keyboard to the heading of the item. The router draws it some frames later: the heading of the item before must not get it. */
  const focusEditor = (s: Selection | null): void => {
    const wanted = keyOf(s);
    let frames = 0;
    const step = (): void => {
      frames += 1;
      const region = editorRef.current;
      const heading = region?.querySelector<HTMLElement>('h1, h2, h3');
      if ((shownItem.current !== wanted || !heading) && frames < FRAMES) {
        requestAnimationFrame(step);
        return;
      }
      if (oneColumn) {
        // The page scrolls: bring the folded outline line and the editor under it to the top.
        const above = document.querySelector('nav[aria-label="Areas of the definition"]');
        if (typeof above?.scrollIntoView === 'function') above.scrollIntoView({ block: 'start' });
      }
      if (heading) heading.tabIndex = -1;
      (heading ?? region)?.focus({ preventScroll: true });
    };
    requestAnimationFrame(() => requestAnimationFrame(step));
  };

  const go = (s: Selection | null, keepTab = false): void => {
    showForm();
    if (s?.area === selection?.area && s?.id === selection?.id) return;
    if (document.activeElement?.matches('input, textarea')) leaveBox();
    const next = new URLSearchParams(params);
    next.delete('area');
    next.delete('item');
    // A rule opens on "Try this rule", whatever tab was open for the last thing.
    if (s?.area === 'routingRule' && !keepTab) next.delete('tab');
    if (s) {
      next.set('area', s.area);
      if (s.id !== undefined) next.set('item', s.id);
    }
    setParams(next);
  };
  const setParam = (key: string, value: string): void => {
    const next = new URLSearchParams(params);
    next.set(key, value);
    setParams(next, { replace: true });
  };

  return {
    selection,
    itemKey,
    tab: tabOpen(params.get('tab'), selection, def),
    viewId: params.get('view') ?? def.views[0]?.id ?? '',
    setParam,
    go,
    /** From the outline: in one column the editor is somewhere else on the page, so the keyboard goes there. */
    choose: (s: Selection): void => {
      go(s);
      if (oneColumn) focusEditor(s);
    },
    /** From a check or a change: the tab stays, the item is shown on the left even when it is already the open one, and the keyboard goes to it. */
    goTo: (s: Selection | null): void => {
      go(s, true);
      setReveal((n) => n + 1);
      focusEditor(s);
    },
    reveal,
    editorRef,
    publishRef,
    versionsRef,
    view,
    show: (v: MiddleView): void => {
      setSideOpen(false);
      setAsked(v);
    },
    close: (v: 'publish' | 'versions'): void => {
      backTo.current = v;
      setAsked('form');
    },
    twoPanes,
    sideOpen: twoPanes && sideOpen,
    toggleSide: (): void => setSideOpen((o) => !o),
  };
}
