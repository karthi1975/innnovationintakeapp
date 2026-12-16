// POST /api/submissions/{id}/ai-suggestions/decisions: "Accept all" (D-53). 1 to 50 decisions on the owner's own
// prefill suggestions, written in ONE transaction: the answers, the marks that say where they came from, the
// decisions, one version bump and one history event, or nothing at all.
//
// A decision that cannot be applied is skipped with a reason and the suggestion is left as it was, so the person can
// still decide it one by one. The batch never replaces an answer the person typed, and never fills a question that
// is hidden once the other accepted answers are in place. Accepted answers are applied in the definition's own
// question order, so a parent (a "Yes") lands before the follow-up it reveals.
import type { DecideSuggestionsBatchRequest, DecideSuggestionsBatchResponse, SkipReason, SkippedSuggestion } from '@intake/shared/api/ai';
import type { AnswerValue, QuestionId } from '@intake/shared/definitions/types';
import { isAnswered, isQuestionVisible, sameValue, validateAnswers } from '@intake/shared/engine/answers/index';
import type { AnswerMetaEntry } from '@intake/shared/engine/workflow/index';
import { ConflictError } from '@intake/shared/ports/errors';
import type { AiSuggestion } from '@intake/shared/ports/ai';
import type { AuthContext, HistoryEvent } from '@intake/shared/ports/models';
import { isImplemented, isStaffTask } from '../../ai/registry.ts';
import type { PrefillPayload } from '../../ai/tasks/prefill.ts';
import { DomainError } from '../../http/domainError.ts';
import { authorize, authorizeRead, loadSubmission, toAggregate } from '../submissions/access.ts';
import { titleAfter } from '../submissions/saveAnswers.ts';
import { resolveSponsorAnswer, sponsorDepsOf } from '../submissions/sponsorFacts.ts';
import type { AiDeps } from './deps.ts';
import { isPrefillPayload, mayAudienceSee, toSuggestionResponse } from './shared.ts';

/** A suggestion decided by someone else between reading and writing is re-planned this many times before giving up. */
const MAX_ATTEMPTS = 3;

const changedUnderneath = (currentVersion: number | undefined): DomainError =>
  new DomainError('CONFLICT', 'Someone else changed this request while you were editing. Reload and try again.', {
    ...(currentVersion !== undefined ? { currentVersion } : {}),
    entity: 'submission',
  });

interface Skipped {
  index: number;
  skip: SkippedSuggestion;
}

export async function decideSuggestionsBatch(deps: AiDeps, actor: AuthContext, id: string, input: DecideSuggestionsBatchRequest): Promise<DecideSuggestionsBatchResponse> {
  for (let attempt = 1; ; attempt += 1) {
    const loaded = await loadSubmission(deps, id);
    const { ws, def } = loaded;
    const audience = authorizeRead(actor, loaded);
    const all = await deps.aiSuggestions.list(ws.id);
    const byId = new Map(all.map((s) => [s.id, s]));

    // 1. Who. Every suggestion this person can see is checked against the policy before anything else is judged,
    //    exactly as the single decision does; one that is not theirs to decide refuses the whole batch (403).
    const jobs = new Map<string, Promise<{ domain?: string } | null>>();
    for (const item of input.decisions) {
      const s = byId.get(item.suggestionId);
      if (!s || s.task === 'doorDraft' || s.task === 'routingAdds' || !mayAudienceSee(audience, s.task)) continue;
      if (!jobs.has(s.jobId)) jobs.set(s.jobId, deps.aiJobs.getJob(ws.id, s.jobId));
      const job = await jobs.get(s.jobId);
      authorize('decideSuggestion', actor, { def, submission: ws, suggestion: s.task, ...(job?.domain !== undefined ? { domain: job.domain } : {}) });
    }

    // 2. The version the person saw, so a stale click is a clean 409 before anything is judged.
    if (ws.version !== input.expectedVersion) throw changedUnderneath(ws.version);

    // 3. Sort each decision into: skipped (with why), rejected, or an accept to apply.
    const skipped: Skipped[] = [];
    const skip = (index: number, suggestionId: string, reason: SkipReason): void => void skipped.push({ index, skip: { suggestionId, reason } });
    const rejects: { index: number; s: AiSuggestion }[] = [];
    const accepts: { index: number; s: AiSuggestion; payload: PrefillPayload; viewId: string }[] = [];
    const seen = new Set<string>();
    input.decisions.forEach((item, index) => {
      const s = byId.get(item.suggestionId);
      // Unknown, or a kind of AI help this person never sees: the same answer, so nothing is revealed.
      if (!s || s.task === 'doorDraft' || s.task === 'routingAdds' || isStaffTask(s.task) || !mayAudienceSee(audience, s.task) || !isImplemented(s.task) || !isPrefillPayload(s.payload)) return skip(index, item.suggestionId, 'invalid');
      if (seen.has(s.id) || s.decision !== undefined || s.supersededByJobId !== undefined) return skip(index, s.id, 'alreadyDecided');
      seen.add(s.id);
      if (item.decision === 'reject') return void rejects.push({ index, s });
      const viewId = def.aiTasks.find((c) => c.kind === s.task)?.targetViewId;
      if (viewId === undefined) return skip(index, s.id, 'invalid');
      accepts.push({ index, s, payload: s.payload, viewId });
    });

    // 4. Writing answers is the owner's, in a stage that lets them edit that form (409 WRONG_STAGE otherwise).
    for (const viewId of new Set(accepts.map((a) => a.viewId))) authorize('saveAnswers', actor, { def, submission: ws, viewId });

    // 5. Apply the accepts in the definition's question order against the answers as they would stand.
    const order = new Map(def.questions.map((q, i) => [q.id, i]));
    const questionIds = new Set(def.questions.map((q) => q.id));
    const work: Record<QuestionId, AnswerValue> = { ...ws.answers };
    const changed: QuestionId[] = [];
    const applied: { index: number; s: AiSuggestion; outcome: 'accepted' | 'rejected' }[] = rejects.map((r) => ({ ...r, outcome: 'rejected' as const }));
    const sorted = [...accepts].sort((a, b) => (order.get(a.payload.questionId) ?? 0) - (order.get(b.payload.questionId) ?? 0) || a.index - b.index);
    for (const a of sorted) {
      let sponsor: Awaited<ReturnType<typeof resolveSponsorAnswer>> | undefined;
      const q = a.payload.questionId;
      const view = def.views.find((v) => v.id === a.viewId);
      if (!questionIds.has(q) || !view?.questionIds.includes(q)) {
        skip(a.index, a.s.id, 'invalid');
      } else if (!isQuestionVisible(def, work, q)) {
        skip(a.index, a.s.id, 'notVisible');
      } else if (isAnswered(work[q]) && !sameValue(work[q], a.payload.value)) {
        skip(a.index, a.s.id, 'wouldOverwrite');
      } else if (validateAnswers(def, { ...work, [q]: a.payload.value }, ws.followUps)[q] !== undefined) {
        skip(a.index, a.s.id, 'invalid');
      } else if (!(sponsor = await resolveSponsorAnswer(sponsorDepsOf(deps), def.questions.find((x) => x.id === q)!, a.payload.value)).ok) {
        // An approved-sponsor suggestion follows the same rule as a save: an inactive or unlisted sponsor is skipped.
        skip(a.index, a.s.id, 'invalid');
      } else {
        // The same value as the person already typed is applied (the suggestion is dealt with) but stays their own answer.
        // An approved sponsor is stored as the snapshot rebuilt from its record, never as the suggestion carried it.
        const value = sponsor.ok ? sponsor.value : a.payload.value;
        if (!sameValue(work[q], value)) {
          work[q] = value;
          changed.push(q);
        }
        applied.push({ index: a.index, s: a.s, outcome: 'accepted' });
      }
    }
    applied.sort((x, y) => x.index - y.index);
    skipped.sort((x, y) => x.index - y.index);
    const skippedOut = skipped.map((x) => x.skip);
    if (applied.length === 0) return { version: ws.version, applied: [], skipped: skippedOut };

    // 6. One transaction.
    const now = deps.clock.now();
    const decided: AiSuggestion[] = applied.map(({ s, outcome }) => ({
      ...s,
      decision: { by: actor.oid, at: now, accepted: outcome === 'accepted', outcome },
    }));
    const meta: Record<QuestionId, AnswerMetaEntry> = { ...ws.answerMeta };
    for (const q of changed) meta[q] = { ...meta[q], source: 'ai', aiDecision: 'accepted' };
    const { answerMeta: _old, ...base } = ws;
    void _old;
    const next = { ...base, answers: work, ...(Object.keys(meta).length > 0 ? { answerMeta: meta } : {}), title: titleAfter(ws, work, changed), updatedAt: now };
    const event: HistoryEvent = {
      id: deps.ids.ulid(),
      submissionId: ws.id,
      typeId: ws.typeId,
      at: now,
      actor: { oid: actor.oid, name: actor.name },
      action: 'aiSuggestionsDecided',
      visibility: 'staff',
      // Ids and counts only: never the suggested text.
      detail: {
        viewId: accepts[0]?.viewId ?? def.aiTasks.find((c) => c.kind === 'prefill')?.targetViewId ?? '',
        changedQuestionIds: changed,
        acceptedQuestionIds: applied.filter((a) => a.outcome === 'accepted').map((a) => (a.s.payload as PrefillPayload).questionId),
        rejectedQuestionIds: applied.filter((a) => a.outcome === 'rejected').map((a) => (a.s.payload as PrefillPayload).questionId),
        ai: { task: 'prefill', batch: true, suggestionIds: applied.map((a) => a.s.id) },
      },
    };
    try {
      const committed = await deps.submissionWriter.commit(toAggregate(next), ws.version, [event], [], decided);
      return {
        version: committed.version,
        applied: applied.map((a, i) => toSuggestionResponse(decided[i]!)!).filter(Boolean),
        skipped: skippedOut,
      };
    } catch (error) {
      if (!(error instanceof ConflictError)) throw error;
      // The request itself moved on: the person must reload. Otherwise a suggestion was decided in the meantime
      // (nothing was written), so judge the batch again against what is there now.
      if (error.currentVersion !== undefined || attempt >= MAX_ATTEMPTS) throw changedUnderneath(error.currentVersion);
    }
  }
}
