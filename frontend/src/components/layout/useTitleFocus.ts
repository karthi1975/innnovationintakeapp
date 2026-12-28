import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

/** The page whose way back had focus when its title was taken off the screen, during the drawing that did it. */
let leftOnBack: string | null = null;

/**
 * Where focus goes when a page's title is drawn: to the heading, unless the person is already on the way back. That is so when they reached the
 * link before the heading took focus (a moment after the page is drawn), and when this title takes the place of the one of the same page (the
 * loaded page after the loading one, the page after "Reload") while they were on its link. Enter then still goes back.
 *
 * `page` names the page: the request and where its way back goes. Undefined when the title is not a request's.
 */
export function useTitleFocus({ page, focus, heading }: { page: string | undefined; focus: boolean; heading: RefObject<HTMLHeadingElement | null> }): RefObject<HTMLAnchorElement | null> {
  const back = useRef<HTMLAnchorElement>(null);

  // In the same drawing, so there is no moment in which a press reaches nothing.
  useLayoutEffect(() => {
    const link = back.current;
    if (page === undefined || link === null) return undefined;
    if (leftOnBack === page) link.focus({ preventScroll: true });
    return () => {
      // The link is still in the page here: React takes the elements away after this.
      if (document.activeElement !== link) return;
      leftOnBack = page;
      // Only the title drawn in the same go may take it over; a page opened later starts at its heading.
      queueMicrotask(() => {
        leftOnBack = null;
      });
    };
  }, [page]);

  // After the drawing, not in it: Fluent's focus tools of the page must be there first, or their hidden edge markers stay tab stops.
  useEffect(() => {
    if (focus && (back.current === null || document.activeElement !== back.current)) heading.current?.focus({ preventScroll: true });
  }, [focus, heading]);

  return back;
}
