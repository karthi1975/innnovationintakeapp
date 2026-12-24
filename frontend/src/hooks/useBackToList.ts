import { useNavigate } from 'react-router';
import type { MouseEvent } from 'react';
import { resetTravel, useTravel } from '../components/motion/index.ts';
import { stepVersionOf } from './stepRecord.ts';

/**
 * The press of the way back on a request's page ("‹ Work queue", "‹ Domain queue"): the title travels back to its row (moment 1). When
 * the person did a step on this request, nothing travels: the list slides the row to where the step moved it (moment 2) instead. A press
 * with a modifier key, or a middle click, follows the link as the browser does.
 *
 * `to` is the list to go back to. `scope` is the step record to read: the default is the request's own; a domain review passes
 * `reviewScope(domain)`, so a step on the request by somebody else's page does not count there.
 *
 * Only this link travels. The browser's own back button (and a swipe back) is not ours: the router does not run it inside a transition,
 * so the title appears in its row without moving. That is accepted; there is no router change for it.
 */
export function useBackToList(id: string, to: string, scope?: string): (e: MouseEvent<HTMLAnchorElement>) => void {
  const go = useTravel();
  const navigate = useNavigate();
  return (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (stepVersionOf(id, scope) !== undefined) {
      // Nothing travels: the row to meet is let go, so the heading is not matched with a row that the list is about to move.
      resetTravel();
      return;
    }
    e.preventDefault();
    go(id, () => navigate(to));
  };
}
