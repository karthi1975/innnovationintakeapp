// Who may read a confirmed committee summary. The combined-insights summary (committeeSummary version 2) quotes the IT domains'
// private answers and sign-off notes, which only staff can read, so the request owner gets nothing of it: not the text, not the
// points, not the differences, draft or confirmed, edited or not. The older plain summary (version 1) is shown to the owner.
import { isCommitteeInsightsPayload } from '@intake/shared/ports/insights';
import type { SuggestionStore } from '@intake/shared/ports/ai';
import type { WorkflowSubmission } from '@intake/shared/engine/workflow/index';

/** True when the confirmed summary on `ws` was confirmed from a version 2 draft (an edit of it counts: it was edited from the quotes). */
export async function summaryIsStaffOnly(store: Pick<SuggestionStore, 'list'> | undefined, ws: Pick<WorkflowSubmission, 'id' | 'committeeSummary'>): Promise<boolean> {
  const cs = ws.committeeSummary;
  if (cs === undefined || cs.confirmedBy === undefined || cs.suggestionId === undefined) return false;
  // No store to check against: keep it from the owner rather than guess.
  if (store === undefined) return true;
  const source = (await store.list(ws.id)).find((s) => s.id === cs.suggestionId && s.task === 'committeeSummary');
  return source !== undefined && isCommitteeInsightsPayload(source.payload);
}
