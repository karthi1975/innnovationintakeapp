// GET /api/submissions/{id}/similar and /similar/domains/{domain} (ARCH-ai-assistance 2.3, 2.0.6, 2.0.7, 5).
// Order: the read rule (so an unreadable request answers exactly as GET submission), then the action rule, then search.
// The read path makes no AI call: vectors are stored. A candidate is shown only after `canShowSimilarCandidate` and a live load.
import type { DomainId } from '@intake/shared/definitions/types';
import type { SimilarDomainSignOff, SimilarExplanation, SimilarItem, SimilarReason, SimilarRequestSummary, SimilarResponse } from '@intake/shared/api/retrieval';
import { effectiveAnswers } from '@intake/shared/engine/answers/index';
import { formatAnswerText } from '@intake/shared/engine/doors/index';
import { canShowSimilarCandidate, isRemovedReview } from '@intake/shared/policy/index';
import type { AuthContext } from '@intake/shared/ports/models';
import type { RequestIndexEntry, RetrievalIndexStore, SimilarAudience } from '@intake/shared/ports/retrieval';
import { DomainError, notFound } from '../../http/domainError.ts';
import type { Explanation } from '../../retrieval/explain.ts';
import { indexText } from '../../retrieval/indexText.ts';
import { search, type LiveText } from '../../retrieval/search.ts';
import { THRESHOLDS, type Thresholds } from '../../retrieval/thresholds.ts';
import { authorize, authorizeRead, loadSubmission, stageLabel, type LoadedSubmission } from '../submissions/access.ts';
import type { SubmissionDeps } from '../submissions/deps.ts';
import { requestCorpusKey, requestsCorpusOf, type RetrievalOptions } from './deps.ts';
import { marksOf } from './marks.ts';

export type SimilarDeps = SubmissionDeps & { retrieval?: RetrievalOptions };

/** Which list: the coordinator's, or one domain's. */
export type SimilarScope = { kind: 'staff' } | { kind: 'domain'; domain: DomainId };

export interface SimilarOptions {
  /** Default: the shipped thresholds (`retrieval/thresholds.ts`). Tests inject their own. */
  thresholds?: Thresholds;
  /** Default 5 s (ARCH 2.3 step 4). */
  budgetMs?: number;
  /** Default: 5 for the coordinator list, 3 for a domain list. */
  limit?: number;
}

export const SEARCH_BUDGET_MS = 5000;
const PROBLEM_QUESTION_ID = 'strat.problem';

export const audienceOf = (scope: SimilarScope): SimilarAudience => (scope.kind === 'domain' ? `domain:${scope.domain}` : 'coordinator');

const none = (state: SimilarResponse['state'], reason: SimilarReason): SimilarResponse => ({ state, reason, rankedBy: 'words', items: [], dismissed: [] });

// ── the corpus cache: one GetItem per search while nothing changed (ARCH 2.0.4) ──
const CACHE = new WeakMap<object, Map<string, { version: number; entries: RequestIndexEntry[] }>>();

async function entriesOf(index: RetrievalIndexStore<RequestIndexEntry>, corpusKey: string): Promise<RequestIndexEntry[]> {
  const meta = await index.getMeta(corpusKey);
  const perStore = CACHE.get(index) ?? new Map();
  CACHE.set(index, perStore);
  const hit = perStore.get(corpusKey);
  if (hit && meta && hit.version === meta.version) return hit.entries;
  const loaded = await index.loadCorpus(corpusKey);
  if (loaded.meta) perStore.set(corpusKey, { version: loaded.meta.version, entries: loaded.entries });
  else perStore.delete(corpusKey);
  return loaded.entries;
}

// ── what is shown about a past request ──

/**
 * The decision, in words, of a decided request: the label of the answer to the question the definition marks as the decision
 * (`decisionOutcome`, for example "Needs further investigation"). Nothing when no question is marked or it is not answered.
 */
export function outcomeOf({ ws, def }: LoadedSubmission): string | undefined {
  if (def.workflow.stages.find((s) => s.id === ws.stage)?.kind !== 'terminal') return undefined;
  const q = def.questions.find((x) => x.decisionOutcome === true && x.type === 'singleChoice');
  if (!q) return undefined;
  const text = formatAnswerText(q, effectiveAnswers(def, ws.answers)[q.id]);
  return text === '' ? undefined : text;
}

export function summaryOf(loaded: LoadedSubmission): SimilarRequestSummary {
  const outcome = outcomeOf(loaded);
  return { id: loaded.ws.id, reference: loaded.ws.reference ?? '', title: loaded.ws.title, stageLabel: stageLabel(loaded.def, loaded.ws.stage), ...(outcome !== undefined ? { outcome } : {}) };
}

function signOffOf(loaded: LoadedSubmission, domain: DomainId): SimilarDomainSignOff | undefined {
  const review = loaded.ws.domainReviews.find((r) => r.domain === domain && !isRemovedReview(loaded.ws, r));
  if (!review) return undefined;
  const comment = review.status === 'signedOff' ? review.comment?.trim() : undefined;
  return { domain, status: review.status, ...(comment ? { comment } : {}) };
}

function explanationOf(e: Explanation): SimilarExplanation {
  if (e.kind === 'phrases') return { kind: 'phrases', phrases: [...e.phrases] };
  if (e.kind === 'rareWords') return { kind: 'rareWords', words: [...e.words] };
  return { kind: 'meaning', label: e.label, subjectExcerpt: e.subjectExcerpt, otherExcerpt: e.otherExcerpt };
}

/** The live problem statement of a request (for the side-by-side excerpts), when the corpus indexes it. */
function problemOf(loaded: LoadedSubmission, questionIds: readonly string[] | undefined): string | undefined {
  if (!questionIds?.includes(PROBLEM_QUESTION_ID)) return undefined;
  const q = loaded.def.questions.find((x) => x.id === PROBLEM_QUESTION_ID);
  if (!q) return undefined;
  const text = formatAnswerText(q, effectiveAnswers(loaded.def, loaded.ws.answers)[PROBLEM_QUESTION_ID]);
  return text === '' ? undefined : text;
}

/** A candidate request the actor may see in this list: the live load plus `canShowSimilarCandidate`. Undefined for anything else, silently. */
export async function loadCandidate(deps: SimilarDeps, actor: AuthContext, id: string, scope: SimilarScope): Promise<LoadedSubmission | undefined> {
  try {
    const loaded = await loadSubmission(deps, id);
    // A draft is never a candidate: it is not indexed, and it answers as a missing request.
    if (loaded.def.workflow.stages.find((s) => s.id === loaded.ws.stage)?.kind === 'draft') return undefined;
    return canShowSimilarCandidate(actor, loaded.ws, scope.kind === 'domain' ? { domain: scope.domain } : {}) ? loaded : undefined;
  } catch (error) {
    if (error instanceof DomainError && error.code === 'NOT_FOUND') return undefined;
    throw error;
  }
}

/** Authorises the subject: the read rule first (same answer as GET submission), then the action rule for the list asked for. */
export function authorizeSubject(actor: AuthContext, loaded: LoadedSubmission, scope: SimilarScope, action: 'similarRequests' | 'similarForDomain' | 'dismissSimilar'): void {
  authorizeRead(actor, loaded);
  authorize(action, actor, { def: loaded.def, submission: loaded.ws, ...(scope.kind === 'domain' ? { domain: scope.domain } : {}) });
  if (scope.kind === 'domain' && !loaded.def.domains.some((d) => d.id === scope.domain)) throw notFound('That domain was not found.');
}

class BudgetExceeded extends Error {}

export async function similarRequests(deps: SimilarDeps, actor: AuthContext, id: string, scope: SimilarScope, options: SimilarOptions = {}): Promise<SimilarResponse> {
  const loaded = await loadSubmission(deps, id);
  authorizeSubject(actor, loaded, scope, scope.kind === 'domain' ? 'similarForDomain' : 'similarRequests');

  const corpus = requestsCorpusOf(loaded.def);
  // A corpus limited to some domains is never read by the coordinator list, and a domain list only for those domains.
  const audienceOk = corpus && (corpus.audience === 'staff' || (scope.kind === 'domain' && corpus.audience.domains.includes(scope.domain)));
  if (!deps.retrieval || !corpus || !audienceOk) return none('notAvailable', 'notSetUp');
  const thresholds = options.thresholds ?? THRESHOLDS;
  if (thresholds.tauWords === null && thresholds.tauMeaning === null) return none('notAvailable', 'notTunedYet');

  const retrieval = deps.retrieval;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new BudgetExceeded()), options.budgetMs ?? SEARCH_BUDGET_MS);
  });
  const work = run();
  work.catch(() => undefined);
  try {
    return await Promise.race([work, late]);
  } catch (error) {
    if (error instanceof BudgetExceeded) return none('unavailable', 'timeout');
    if (error instanceof DomainError) throw error;
    return none('unavailable', 'failed');
  } finally {
    clearTimeout(timer);
  }

  async function run(): Promise<SimilarResponse> {
    const key = requestCorpusKey(loaded.ws.typeId);
    const subject = await retrieval.index.getEntry(key, loaded.ws.id);
    if (!subject) return none('notAvailable', 'notIndexedYet');
    const audience = audienceOf(scope);
    const [entries, marks] = await Promise.all([entriesOf(retrieval.index, key), marksOf(retrieval.index)?.listMarks(loaded.ws.id, audience) ?? Promise.resolve([])]);
    const hidden = new Set(marks.map((m) => m.otherId));
    const subjectText = indexText(loaded.def, corpus!, loaded.ws.answers).text;
    const seen = new Map<string, LoadedSubmission>();

    const result = await search({
      subject: { id: subject.id, terms: subject.terms, length: subject.length, vector: subject.vector, vectorModel: subject.vectorModel, vectorDims: subject.vectorDims },
      subjectLive: { text: subjectText, problem: problemOf(loaded, corpus!.questionIds) },
      entries,
      scope: scope.kind === 'domain' ? { kind: 'domain', domain: scope.domain } : { kind: 'staff' },
      ...(options.limit !== undefined ? { limit: options.limit } : {}),
      thresholds,
      resolve: async (candidateId): Promise<LiveText | undefined> => {
        if (hidden.has(candidateId)) return undefined;
        const candidate = await loadCandidate(deps, actor, candidateId, scope);
        if (!candidate || candidate.ws.typeId !== loaded.ws.typeId) return undefined;
        const candidateCorpus = requestsCorpusOf(candidate.def) ?? corpus!;
        seen.set(candidateId, candidate);
        return { text: indexText(candidate.def, candidateCorpus, candidate.ws.answers).text, problem: problemOf(candidate, candidateCorpus.questionIds) };
      },
    });

    const items: SimilarItem[] = result.matches.map((m) => {
      const candidate = seen.get(m.id)!;
      const signOff = scope.kind === 'domain' ? signOffOf(candidate, scope.domain) : undefined;
      return { ...summaryOf(candidate), matchedBy: m.matchedBy, explanation: explanationOf(m.explanation), ...(signOff ? { domainSignOff: signOff } : {}) };
    });

    const dismissed: SimilarRequestSummary[] = [];
    for (const mark of marks) {
      const candidate = await loadCandidate(deps, actor, mark.otherId, scope);
      if (candidate) dismissed.push(summaryOf(candidate));
    }
    return { state: 'ok', rankedBy: result.rankedBy, items, dismissed };
  }
}
