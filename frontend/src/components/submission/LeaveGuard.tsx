/**
 * LeaveGuard: the leave-page warnings while anything is unsaved (D-38): the browser's own for a reload or
 * closing the tab, and ours for a link inside the app. Moving between steps of the same form is not leaving,
 * so only a change of page is stopped. Shared by the one-question form and the one-screen AI page.
 *
 * A thin user of the page's one warning (`components/layout/unsaved`, ADR-S7): on its own it is that warning, with the words "N unsaved
 * answers"; inside an `UnsavedGuard` it reports there ("Your answer is not saved.") and adds no second blocker.
 * A request that was sent goes to its receipt whatever is unsaved here: those words are shown there (`UnsentWords`).
 */
import { useContext } from 'react';
import type { useAutosave } from '../../hooks/useAutosave.ts';
import { useInsideGuard, useLeaveWarning, useUnsaved } from '../layout/unsaved/index.ts';
import { AppLeaveDialog } from './AppLeaveDialog.tsx';
import { SendPageContext } from './sendPage.ts';

type Auto = Pick<ReturnType<typeof useAutosave>, 'hasUnsaved' | 'unsaved'>;

function OwnWarning({ auto }: { auto: Auto }) {
  const page = useContext(SendPageContext);
  const warning = useLeaveWarning({ hasUnsaved: () => !page?.wasSent() && auto.hasUnsaved(), count: auto.unsaved });
  return warning.blocked ? <AppLeaveDialog open unsaved={Math.max(auto.unsaved, 1)} onStay={warning.stay} onLeave={warning.leave} /> : null;
}

function ReportedWarning({ auto }: { auto: Auto }) {
  useUnsaved('answer', auto.unsaved > 0 || auto.hasUnsaved(), Math.max(auto.unsaved, 1));
  return null;
}

export function LeaveGuard({ auto }: { auto: Auto }) {
  return useInsideGuard() ? <ReportedWarning auto={auto} /> : <OwnWarning auto={auto} />;
}
