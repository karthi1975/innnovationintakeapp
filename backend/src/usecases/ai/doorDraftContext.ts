// IR-A19: which context a door draft is made from (ADR-A4, ARCH-ai-assistance 1.3 and 2.4), and what of a past request goes in it.
// The rule is code, driven by data in the definition: the model never chooses. Retrieval only when ALL hold:
//   1. the asker is staff for this request (the owner who is not staff never gets it: a requester-triggered task is direct inference);
//   2. the door's `doorDraft` task names a `retrieval` corpus, and the definition has that requests corpus;
//   3. the retrieval layer is wired, the thresholds are set, and this request is in the index;
//   4. `similarRequests` (domain scope: the one access path, with a live `readSubmission` check per candidate) returns at least one
//      past request that this domain reviewed and the asker may open.
// Anything else is direct inference, with the reason recorded. Nothing here throws on a retrieval failure: the draft still runs.
import type { DomainId, AiTaskConfig } from '@intake/shared/definitions/types';
import { effectiveAnswers } from '@intake/shared/engine/answers/index';
import { formatAnswerText } from '@intake/shared/engine/doors/index';
import { isRemovedReview } from '@intake/shared/policy/index';
import type { ContextReason, PastContext } from '@intake/shared/ports/ai';
import type { AuthContext } from '@intake/shared/ports/models';
import { DomainError } from '../../http/domainError.ts';
import { mayReachModel } from '../../ai/sourceText.ts';
import { doorDraftTargets } from '../../ai/tasks/doorDraft.ts';
import { committedAnswers } from '../doors/committed.ts';
import { requestsCorpusOf } from '../retrieval/deps.ts';
import { loadCandidate, outcomeOf, similarRequests, type SimilarDeps, type SimilarScope } from '../retrieval/similarRequests.ts';
import type { Thresholds } from '../../retrieval/thresholds.ts';
import { audienceFor, type LoadedSubmission } from '../submissions/access.ts';
import type { AiDeps } from './deps.ts';
import type { JobContext } from './startJob.ts';

/** Most past requests in one prompt (ARCH 2.4: at most 3). */
export const MAX_PAST = 3;
/** Retrieval's own budget on the request path (ARCH 2.4 step 4: synchronous, no AI, 3 s). */
export const RETRIEVAL_BUDGET_MS = 3000;
/** Requester text of one past request, in characters (ARCH 2.4 step 3). */
export const MAX_PAST_TEXT = 2000;

export type DoorDraftContextDeps = AiDeps & Pick<SimilarDeps, 'retrieval'>;

export interface DoorDraftContextOptions {
  /** Default: the shipped thresholds. Tests inject their own. */
  thresholds?: Thresholds;
  /** Default 3 s. */
  budgetMs?: number;
}

const direct = (reason: ContextReason): JobContext => ({ mode: 'direct', reason });

const STATUS_WORDS = { awaiting: 'In review', signedOff: 'Signed off', needsReReview: 'Needs another review' } as const;

/** The parts of a past request the prompt may carry, from the live request, for one domain. Never another domain's answers, the sponsor, people, attachments. */
async function pastOf(deps: DoorDraftContextDeps, past: LoadedSubmission, domain: DomainId, config: AiTaskConfig): Promise<PastContext> {
  const { def, ws } = past;
  const sections: PastContext['sections'] = [];

  // 1. The indexed requester text (the corpus's own question list, text only, passing `mayReachModel`), at most MAX_PAST_TEXT characters.
  const corpus = requestsCorpusOf(def);
  if (corpus) {
    const effective = effectiveAnswers(def, ws.answers);
    const byId = new Map(def.questions.map((q) => [q.id, q]));
    let left = MAX_PAST_TEXT;
    for (const id of corpus.questionIds ?? []) {
      const q = byId.get(id);
      if (!q || left <= 0 || q.scope === 'door' || !(q.type === 'shortText' || q.type === 'longText') || !mayReachModel(q)) continue;
      const text = formatAnswerText(q, effective[id]);
      if (text === '') continue;
      sections.push({ id: q.id, label: q.label, text: text.length > left ? text.slice(0, left) : text });
      left -= text.length;
    }
  }

  // 2. This domain's own committed door answers (the questions of the door's draft view; never another door's).
  const committed = committedAnswers(def, ws, (await deps.doors.load(ws.id)).answers);
  for (const q of doorDraftTargets(def, config)) {
    const text = formatAnswerText(q, committed[q.id]);
    if (text !== '') sections.push({ id: q.id, label: q.label, text });
  }

  // 3. This domain's sign-off: status and, when it signed off, the comment.
  const review = ws.domainReviews.find((r) => r.domain === domain && !isRemovedReview(ws, r));
  if (review) {
    const comment = review.status === 'signedOff' ? review.comment?.trim() : undefined;
    sections.push({ id: 'signOff', label: 'Sign-off by this domain', text: comment ? `${STATUS_WORDS[review.status]}: ${comment}` : STATUS_WORDS[review.status] });
  }

  const outcome = outcomeOf(past);
  return { requestId: ws.id, reference: ws.reference ?? '', title: ws.title, ...(outcome !== undefined ? { outcome } : {}), sections };
}

/**
 * Chooses the context for a door draft and assembles it. `loaded` is the request the draft is for; `config` the door's `doorDraft` task.
 * The caller has already authorised the draft itself (`aiDoorDraft`); this decides only what the prompt carries besides the request.
 */
export async function chooseDoorDraftContext(deps: DoorDraftContextDeps, actor: AuthContext, loaded: LoadedSubmission, config: AiTaskConfig, domain: DomainId, options: DoorDraftContextOptions = {}): Promise<JobContext> {
  const { ws, def } = loaded;
  // A requester-triggered task is direct inference, never retrieval (ADR-A4).
  if (audienceFor(actor, ws) === 'submitter') return direct('requesterTriggered');
  if (!config.retrieval) return direct('notEnabled');
  const corpus = requestsCorpusOf(def);
  if (!deps.retrieval || !corpus || corpus.id !== config.retrieval.corpusId) return direct('notSetUp');

  const scope: SimilarScope = { kind: 'domain', domain };
  const limit = Math.max(1, Math.min(MAX_PAST, Math.floor(config.retrieval.maxItems) || MAX_PAST));
  try {
    const found = await similarRequests(deps, actor, ws.id, scope, { limit, budgetMs: options.budgetMs ?? RETRIEVAL_BUDGET_MS, ...(options.thresholds ? { thresholds: options.thresholds } : {}) });
    if (found.state !== 'ok') return direct(found.reason ?? 'failed');
    const past: PastContext[] = [];
    for (const item of found.items.slice(0, limit)) {
      // The same access path again, live, right before the text is read: a request the asker cannot open is never loaded into a prompt.
      const candidate = await loadCandidate(deps, actor, item.id, scope);
      if (candidate) past.push(await pastOf(deps, candidate, domain, config));
    }
    if (past.length === 0) return direct('noMatch');
    return { mode: 'retrieval', reason: 'retrieval', refs: past.map((p) => p.requestId), past };
  } catch (error) {
    return direct(error instanceof DomainError ? 'notPermitted' : 'failed');
  }
}
