// IR-A19: what the doors view says about the context of each door's latest AI draft, for ONE reader (ARCH-ai-assistance 2.4 control (e), 5).
// The refs stored on the suggestion are ids. Each is loaded and checked again with the same access rule as the similar-request lists
// (`loadCandidate`: live load, then `readSubmission`); one the reader may not open is left out, silently and without a count.
import type { DraftContextView } from '@intake/shared/api/doors';
import type { AiJobStore, SuggestionStore } from '@intake/shared/ports/index';
import type { AuthContext } from '@intake/shared/ports/models';
import { draftConfigOf, draftRequirementOf } from './doorDraftScope.ts';
import { audienceFor } from '../submissions/access.ts';
import type { DoorScope } from '../doors/scope.ts';
import { loadCandidate, summaryOf, type SimilarDeps } from '../retrieval/similarRequests.ts';

/** The stores a doors read needs to find the latest draft. Absent (a composition root without AI): no draft context is returned. */
export type DraftContextDeps = SimilarDeps & { aiJobs?: AiJobStore; aiSuggestions?: SuggestionStore };

export async function draftContextsFor(deps: DraftContextDeps, scope: DoorScope, actor: AuthContext): Promise<Map<string, DraftContextView>> {
  const out = new Map<string, DraftContextView>();
  const { aiJobs, aiSuggestions } = deps;
  // The owner never gets it: comparisons with past requests are for staff.
  if (!aiJobs || !aiSuggestions || audienceFor(actor, scope.ws) !== 'staff') return out;
  const configs = (scope.def.doorRequirements ?? []).flatMap((r) => {
    const config = draftConfigOf(scope.def, r);
    return config && draftRequirementOf(scope.def, config)?.id === r.id ? [r] : [];
  });
  if (configs.length === 0) return out;

  const suggestions = (await aiSuggestions.list(scope.ws.id)).filter((s) => s.task === 'doorDraft');
  for (const r of configs) {
    // Creation order: the last suggestion of this requirement belongs to its latest draft.
    const latest = suggestions.filter((s) => (s.payload as { requirementId?: unknown } | null)?.requirementId === r.id).at(-1);
    if (!latest) continue;
    const job = await aiJobs.getJob(scope.ws.id, latest.jobId);
    const stored = latest.contextRefs ?? job?.contextRefs ?? [];
    const refs: DraftContextView['refs'] = [];
    for (const id of stored) {
      const past = await loadCandidate(deps, actor, id, { kind: 'staff' });
      if (past) refs.push(summaryOf(past));
    }
    const mode = job?.contextMode ?? (stored.length > 0 ? 'retrieval' : 'direct');
    // The count is read from the job loaded above (no extra read) and goes only to those who may read this draft's brief: the coordinator, an admin, a reviewer of the domain.
    const mayCount = actor.roles.includes('ba') || actor.roles.includes('admin') || actor.roles.includes(`domain:${r.domain}`);
    const leftOut = mayCount && typeof job?.leftOut === 'number' && job.leftOut > 0 ? job.leftOut : undefined;
    out.set(r.id, { mode, reason: job?.contextReason ?? (mode === 'retrieval' ? 'retrieval' : 'notEnabled'), refs, ...(leftOut !== undefined ? { leftOut } : {}) });
  }
  return out;
}
