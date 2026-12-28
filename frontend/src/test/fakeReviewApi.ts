/**
 * An in-test fake of the IT domain review and governance API (`shared/src/api/review.ts`), installed as the axios
 * adapter of the app's one client. It serves the seed definition to staff, the request as staff read it, the domain
 * queue, the review page and its writes (assign, sign-off, withdraw, flag) and the two governance steps. It honours
 * the review's own version (409 `CONFLICT`), requires a reason to withdraw or flag (400), refuses a sign-off while
 * `signOffBlocked` has reasons (409 `REQUIREMENT_UNMET` with `blockedBy`), and refuses governance steps with the
 * engine's own words while a domain has not signed. Door routes answer an empty overview. Test support only.
 */
import type { ApiErrorBody, ErrorCode } from '@intake/shared/api/common';
import { ERROR_STATUS } from '@intake/shared/api/common';
import type { DoorRequirementView } from '@intake/shared/api/doors';
import type { MeResponse } from '@intake/shared/api/me';
import type { DomainQueueItem, DomainReviewDetail, ReviewDisplayStatus, ReviewPeerView } from '@intake/shared/api/review';
import type { SaveAnswersRequest, TransitionRequest } from '@intake/shared/api/submissions';
import type { MisrouteFlagView } from '@intake/shared/api/workspace';
import { INNOVATION_DEFINITION } from '@intake/shared/definitions/seed/index';
import type { AnswerValue } from '@intake/shared/definitions/types';
import type { HistoryEvent } from '@intake/shared/ports/models';
import { viewComplete } from '@intake/shared/engine/answers/index';
import { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { api } from '../services/api.ts';

export const LABELS: Record<string, string> = { security: 'Security', legal: 'Legal', data: 'Data' };
const STAGE_LABEL: Record<string, string> = { domainReview: 'In domain review', governance: 'With governance', decided: 'Decided' };

export interface FakeReview {
  domain: string;
  status: ReviewDisplayStatus;
  version: number;
  routedReason: string;
  /** Set with `routedKind: 'addedByAi'`: what the reviewer of an AI-added domain reads. */
  aiAdded?: DomainReviewDetail['aiAdded'];
  routedKind?: 'needed' | 'toCheck' | 'alsoNeeded' | 'changedByHand' | 'addedByAi';
  reviewer?: string;
  comment?: string;
  signedOffAt?: string;
  assignee?: { oid: string; name: string };
  withdrawal?: { reason: string; by: string; at: string };
  requirements?: DoorRequirementView[];
  /** Reasons the sign-off is blocked (the server's door words). */
  signOffBlocked: string[];
  /** Sent when unmet requirements are the whole reason it is blocked (T21). */
  unmetRequirementIds?: string[];
  /** `routedReason` as one line per reason (T21). */
  routedReasons?: string[];
}

export interface FakeCall {
  method: string;
  path: string;
  body?: unknown;
  params?: Record<string, unknown>;
}

export class FakeReviewApi {
  calls: FakeCall[] = [];
  me: MeResponse = {
    oid: 'sec-oid', email: 'sec@example.org', name: 'Rae Security', roles: ['domain:security'], domains: ['security'],
    capabilities: { scoringAvailable: false, attachmentsAvailable: false, phiWarning: true },
  };
  id = 'r1';
  stage = 'domainReview';
  version = 5;
  reference = 'INN-2026-0007';
  title = 'Bedside discharge checklist';
  answers: Record<string, AnswerValue> = { 'basics.title': 'Bedside discharge checklist', 'strat.problem': 'Nurses re-enter the same steps in three systems.' };
  reviews: FakeReview[] = [];
  /** The staff history, oldest first. A recorded decision adds its own event. */
  history: HistoryEvent[] = [];
  /** The answers of the IT domains' own questions (the doors overview). */
  doorAnswers: Record<string, AnswerValue> = {};
  flags: MisrouteFlagView[] = [];
  /** The definition served to staff (a copy, so a test may change it). */
  definition = structuredClone(INNOVATION_DEFINITION) as typeof INNOVATION_DEFINITION;
  /** The next write on a review fails with a conflict (once). */
  conflictOnce = false;
  /** A colleague changed the request: the next step (a transition) is refused with a CONFLICT. */
  conflictOnTransition = false;
  /** The next step (a transition) fails with a server error (once): the answers it follows were already saved. */
  failTransitionOnce = false;
  /** The next step (a transition) gets no answer at all, as if the connection dropped (once): it may or may not have been taken. */
  dropTransitionOnce = false;
  /** The next step IS taken, but the answer is lost on the way (once): the connection drops after the server stored it. */
  lostAnswerAfterApplying = false;
  /** The next step is refused with a reason (once), as the server refuses a step whose requirement is no longer met. */
  refuseTransitionOnce = false;
  /** Runs when a step arrives, before the server judges it (a colleague acts in between). */
  onTransition: (() => void) | null = null;
  /** The server lists the record step (default). False: it is not offered at all. */
  recordListed = true;
  /** The next save of answers fails with a server error (once). */
  failSaveOnce = false;
  /** Steps wait for this while it is set: a slow answer. */
  holdTransition: Promise<void> | null = null;
  /** Like the server since D-77: a sign-off on an unassigned review makes the caller its assignee (off by default). */
  autoAssign = false;
  /** Queue rows beyond the reviews (for paging). */
  extraRows = 0;
  /** Further rows of the "needs another look" and "signed off" kinds (the finished fold, the merged read). */
  extraStale = 0;
  extraSigned = 0;
  /** While set, a read of a review fails with a server error. */
  failReviewReads = false;
  /** When set, the next queue read fails (once). */
  queueFailsOnce = false;
  /** Queue reads wait for this while it is set: a slow answer. */
  holdQueue: Promise<void> | null = null;
  private previous: typeof api.defaults.adapter;

  constructor() {
    this.reviews = [this.review('security'), this.review('legal')];
  }

  review(domain: string, extra: Partial<FakeReview> = {}): FakeReview {
    return { domain, status: 'awaiting', version: 1, routedReason: `Routed to ${LABELS[domain] ?? domain}: this is not an existing service scope.`, signOffBlocked: [], ...extra };
  }
  install(): void {
    this.previous = api.defaults.adapter;
    api.defaults.adapter = (config) => this.handle(config);
  }
  uninstall(): void {
    if (this.previous !== undefined) api.defaults.adapter = this.previous;
  }
  writes(): FakeCall[] {
    return this.calls.filter((c) => c.method !== 'GET');
  }
  of(domain: string): FakeReview {
    const r = this.reviews.find((x) => x.domain === domain);
    if (!r) throw new Error(`fake: no review ${domain}`);
    return r;
  }

  private peers(): ReviewPeerView[] {
    return this.reviews.map((r) => ({
      domain: r.domain, label: LABELS[r.domain] ?? r.domain, status: r.status,
      ...(r.routedKind === 'addedByAi' ? { addedByAi: true as const } : {}),
      ...(r.status === 'signedOff' || r.status === 'stale' ? { reviewer: r.reviewer ?? 'Someone' } : {}),
      ...(r.signedOffAt ? { signedOffAt: r.signedOffAt } : {}),
      ...(r.comment ? { comment: r.comment } : {}),
    }));
  }

  private detail(r: FakeReview): DomainReviewDetail {
    const open = this.stage === 'domainReview' || this.stage === 'governance';
    const signed = r.status === 'signedOff';
    const mine = this.me.domains.includes(r.domain);
    const blocked = r.signOffBlocked;
    return {
      submissionId: this.id, reference: this.reference, title: this.title, domain: r.domain, domainLabel: LABELS[r.domain] ?? r.domain,
      stage: { id: this.stage, label: STAGE_LABEL[this.stage] ?? this.stage }, version: r.version, requestVersion: this.version, status: r.status,
      closed: !open, routedReason: r.routedReason, ...(r.routedReasons ? { routedReasons: r.routedReasons } : {}), ...(r.routedKind ? { routedKind: r.routedKind } : {}), ...(r.aiAdded ? { aiAdded: r.aiAdded } : {}), openedAt: '2026-12-01T09:00:00.000Z',
      ...(r.reviewer && (signed || r.status === 'stale') ? { signedOff: { by: r.reviewer, at: r.signedOffAt ?? '2026-12-02T09:00:00.000Z', ...(r.comment ? { comment: r.comment } : {}) } } : {}),
      ...(r.withdrawal ? { withdrawal: r.withdrawal } : {}),
      ...(r.assignee ? { assignee: r.assignee } : {}), assignedToMe: r.assignee?.oid === this.me.oid,
      peers: this.peers(), flags: this.flags.filter((f) => f.domain === r.domain),
      actions: {
        signOff: { allowed: open && mine && (!signed) && blocked.length === 0, reasons: blocked, ...(r.unmetRequirementIds ? { unmetRequirementIds: r.unmetRequirementIds } : {}) },
        withdrawSignOff: { allowed: open && mine && signed, reasons: signed ? [] : ['There is no sign-off to withdraw.'] },
        flagMisrouted: this.flags.some((f) => f.domain === r.domain && f.status === 'open') ? { allowed: false, reasons: ['You already have an open flag on this request.'] } : { allowed: open && mine, reasons: [] },
        assignToMe: { allowed: open && mine, reasons: [] },
      },
      ...(r.requirements ? { requirements: r.requirements } : {}),
    };
  }

  private staffResponse() {
    const waiting = this.reviews.filter((r) => r.status !== 'signedOff');
    const baseReasons = [...waiting.map((r) => `${LABELS[r.domain]} has not signed off yet.`), ...(this.flags.some((f) => f.status === 'open') ? ['A domain flagged this request as misrouted. Resolve the flag first.'] : [])];
    // Like the real server, "record the decision" also needs the decision form of the served definition to be complete in what is SAVED,
    // not just typed: the decision and its date, and any other question that definition makes required (an older stored one does).
    const unsaved = viewComplete(this.definition, 'governanceDecision', this.answers).missing.filter((m) => m.questionId !== 'gov.body').map((m) => `Answer "${m.label}" to continue.`);
    const act = (transitionId: string, label: string, stages: string[]) => {
      const reasons = [...baseReasons, ...(transitionId === 'recordDecision' ? unsaved : [])];
      return stages.includes(this.stage) ? { transitionId, label, allowed: reasons.length === 0, reasons, reason: 'none' as const, ...(reasons.length > 0 ? { code: 'REQUIREMENT_UNMET' as const } : {}) } : { transitionId, label, allowed: false, code: 'WRONG_STAGE' as const, reasons: ['This step is not available in the current stage.'], reason: 'none' as const };
    };
    return {
      audience: 'staff', version: this.version, definitionVersion: 1, editableViewIds: this.stage === 'governance' ? ['governanceDecision'] : [],
      // Like the server, a step is listed only to a person who may take it: Reopen is an administrator's.
      actions: [
        act('toGovernance', 'Send to governance', ['domainReview']),
        ...(this.recordListed ? [act('recordDecision', 'Record decision', ['governance'])] : []),
        ...(this.me.roles.includes('admin') ? [{ transitionId: 'reopen', label: 'Reopen', allowed: this.stage === 'decided', reasons: this.stage === 'decided' ? [] : ['This step is not available in the current stage.'], reason: 'required' as const }] : []),
      ],
      submission: {
        id: this.id, typeId: 'innovation', definitionVersion: 1, reference: this.reference, stage: this.stage, title: this.title, version: this.version,
        submitter: { oid: 'sam-oid', name: 'Sam Ortiz', email: 'sam@example.org' }, answers: this.answers, visibleAnswers: {}, answerMeta: {}, followUps: [],
        misrouteFlags: this.flags.map((f) => ({ ...f })),
        domainReviews: this.reviews.map((r) => ({ domain: r.domain, status: r.status === 'stale' ? 'signedOff' : r.status, openedAt: '2026-12-01T09:00:00.000Z', ...(this.stage === 'decided' ? { closedAt: '2026-12-06T09:00:00.000Z' } : {}) })), extra: {},
      },
    };
  }

  private fail(config: InternalAxiosRequestConfig, code: ErrorCode, message: string, extra: Partial<ApiErrorBody['error']> = {}): never {
    const status = ERROR_STATUS[code];
    throw new AxiosError(message, String(status), config, {}, { data: { error: { code, message, ...extra } } satisfies ApiErrorBody, status, statusText: '', headers: {}, config });
  }
  private ok<T>(config: InternalAxiosRequestConfig, data: T) {
    return { data, status: 200, statusText: 'OK', headers: {}, config, request: {} };
  }

  private stateOf(status: ReviewDisplayStatus): 'signedOff' | 'waiting' | 'again' {
    return status === 'signedOff' ? 'signedOff' : status === 'stale' ? 'again' : 'waiting';
  }

  /** Every routed domain and where it stands, names and states only (never who has a review, never a flag). */
  private domainStates(own: FakeReview, n: number) {
    const rows = n === 0 ? this.reviews : [own];
    return rows.map((x) => ({ domain: x.domain, label: LABELS[x.domain] ?? x.domain, state: this.stateOf(x.status), since: '2026-12-01T09:00:00.000Z' }));
  }

  private queueItem(r: FakeReview, n = 0): DomainQueueItem {
    return {
      domains: this.domainStates(r, n),
      id: n === 0 ? this.id : `x${n}`, typeId: 'innovation', reference: n === 0 ? this.reference : `INN-2026-1${String(n).padStart(3, '0')}`, title: n === 0 ? this.title : `Extra request ${n}`, submitterName: 'Sam Ortiz',
      stage: { id: this.stage, label: STAGE_LABEL[this.stage] ?? this.stage }, domain: r.domain, reviewStatus: r.status, ...(r.assignee ? { assignee: r.assignee } : {}),
      assignedToMe: r.assignee?.oid === this.me.oid, version: r.version, openedAt: '2026-12-01T09:00:00.000Z', ageDays: 3, routedReason: r.routedReason,
      updatedAt: '2026-12-01T09:00:00.000Z',
    };
  }

  private async handle(config: InternalAxiosRequestConfig) {
    const method = (config.method ?? 'get').toUpperCase();
    const path = (config.url ?? '').replace(/^\/api/, '').split('?')[0] ?? '';
    const body: unknown = typeof config.data === 'string' && config.data ? JSON.parse(config.data) : config.data;
    this.calls.push({ method, path, body, ...(config.params ? { params: config.params as Record<string, unknown> } : {}) });

    if (method === 'GET' && path === '/me') return this.ok(config, this.me);
    if (method === 'GET' && path === '/types') return this.ok(config, { items: [{ id: 'innovation', label: 'Innovation', description: '', referencePrefix: 'INN', order: 1, publishedVersion: 1, startable: true, aiDraft: true }] });
    if (method === 'GET' && /^\/types\/[^/]+\/definitions\/\d+$/.test(path)) return this.ok(config, { typeId: 'innovation', version: 1, audience: 'staff', definition: this.definition });

    const q = /^\/queues\/([^/]+)\/domains\/([^/]+)$/.exec(path);
    if (method === 'GET' && q) {
      const domain = decodeURIComponent(q[2] ?? '');
      if (!this.me.domains.includes(domain)) this.fail(config, 'FORBIDDEN', 'You review for other IT domains.');
      const p = (config.params ?? {}) as { status?: string; cursor?: string; limit?: number };
      const status = p.status ?? 'awaiting';
      const mine = this.reviews.filter((r) => r.domain === domain);
      if (this.holdQueue) await this.holdQueue;
      if (this.queueFailsOnce) {
        this.queueFailsOnce = false;
        this.fail(config, 'INTERNAL', 'The queue could not be read.');
      }
      const more = (n: number, kind: ReviewDisplayStatus, from: number) => Array.from({ length: n }, (_, i) => this.queueItem(this.review(domain, { status: kind }), from + i));
      const rows = [
        ...mine.filter((r) => r.status === status || (status === 'needsReReview' && r.status === 'stale')).map((r) => this.queueItem(r)),
        ...(status === 'awaiting' ? Array.from({ length: this.extraRows }, (_, i) => this.queueItem(this.review(domain), i + 1)) : []),
        ...(status === 'needsReReview' ? more(this.extraStale, 'stale', 500) : []),
        ...(status === 'signedOff' ? more(this.extraSigned, 'signedOff', 900) : []),
      ];
      const start = p.cursor ? Number(p.cursor) : 0;
      const limit = p.limit ?? 50;
      const next = start + limit < rows.length ? String(start + limit) : undefined;
      const count = (s: string) => mine.filter((r) => r.status === s || (s === 'needsReReview' && r.status === 'stale')).length + (s === 'awaiting' ? this.extraRows : s === 'needsReReview' ? this.extraStale : s === 'signedOff' ? this.extraSigned : 0);
      return this.ok(config, { typeId: 'innovation', domain: { id: domain, label: LABELS[domain] ?? domain }, status, counts: { awaiting: count('awaiting'), signedOff: count('signedOff'), needsReReview: count('needsReReview') }, items: rows.slice(start, start + limit), ...(next ? { cursor: next } : {}), total: rows.length });
    }

    if (method === 'GET' && /^\/submissions\/[^/]+\/doors$/.test(path)) return this.ok(config, { submissionId: this.id, audience: 'staff', requirements: this.reviews.flatMap((r) => r.requirements ?? []), answers: this.doorAnswers, answerRevs: {}, answersVersion: 0 });
    if (method === 'GET' && /^\/submissions\/[^/]+\/history$/.test(path)) return this.ok(config, { audience: 'staff', items: this.history });
    if (method === 'GET' && /^\/submissions\/[^/]+$/.test(path)) return this.ok(config, this.staffResponse());

    const rv = /^\/submissions\/([^/]+)\/domains\/([^/]+)(?:\/(assignee|sign-off|misroute-flags))?$/.exec(path);
    if (rv) {
      const domain = decodeURIComponent(rv[2] ?? '');
      const r = this.reviews.find((x) => x.domain === domain);
      if (!r || !(this.me.domains.includes(domain) || this.me.roles.includes('ba') || this.me.roles.includes('admin'))) this.fail(config, 'FORBIDDEN', 'This review is not yours.');
      const sub = rv[3];
      if (method === 'GET' && sub === undefined) {
        if (this.failReviewReads) this.fail(config, 'INTERNAL', 'The review could not be read.');
        return this.ok(config, this.detail(r));
      }
      const req = (body ?? {}) as { expectedVersion?: number; reason?: string; comment?: string; oid?: string | null };
      if (sub !== 'misroute-flags') {
        if (this.conflictOnce) {
          this.conflictOnce = false;
          r.version += 1;
          this.fail(config, 'CONFLICT', 'This review changed since you loaded it.', { currentVersion: r.version, entity: 'submission' });
        }
        if (req.expectedVersion !== r.version) this.fail(config, 'CONFLICT', 'This review changed since you loaded it.', { currentVersion: r.version, entity: 'submission' });
      }
      if (method === 'PUT' && sub === 'assignee') {
        if (req.oid === null) delete r.assignee;
        else r.assignee = { oid: this.me.oid, name: this.me.name };
        r.version += 1;
        return this.ok(config, { review: this.detail(r) });
      }
      if (method === 'POST' && sub === 'sign-off') {
        if (r.signOffBlocked.length > 0) this.fail(config, 'REQUIREMENT_UNMET', 'Sign-off is blocked.', { blockedBy: r.signOffBlocked });
        Object.assign(r, { status: 'signedOff', reviewer: this.me.name, signedOffAt: '2026-12-03T09:00:00.000Z', version: r.version + 1 });
        if (req.comment) r.comment = req.comment;
        if (this.autoAssign && !r.assignee) r.assignee = { oid: this.me.oid, name: this.me.name };
        delete r.withdrawal;
        return this.ok(config, { review: this.detail(r) });
      }
      if (method === 'DELETE' && sub === 'sign-off') {
        if (!req.reason?.trim()) this.fail(config, 'VALIDATION', 'Say why you are withdrawing the sign-off.');
        r.status = 'awaiting';
        r.withdrawal = { reason: req.reason, by: this.me.name, at: '2026-12-04T09:00:00.000Z' };
        delete r.comment;
        r.version += 1;
        return this.ok(config, { review: this.detail(r) });
      }
      if (method === 'POST' && sub === 'misroute-flags') {
        if (!req.reason?.trim()) this.fail(config, 'VALIDATION', 'Say why this request is not for your IT domain.');
        const flag: MisrouteFlagView = { id: `f${this.flags.length + 1}`, domain, domainLabel: LABELS[domain] ?? domain, reason: req.reason, by: { oid: this.me.oid, name: this.me.name }, at: '2026-12-04T10:00:00.000Z', status: 'open' };
        this.flags.push(flag);
        return this.ok(config, { flag });
      }
    }

    const tr = /^\/submissions\/[^/]+\/transitions$/.exec(path);
    if (method === 'POST' && tr) {
      const req = body as TransitionRequest;
      if (this.holdTransition) await this.holdTransition;
      if (this.dropTransitionOnce) {
        this.dropTransitionOnce = false;
        throw new AxiosError('Network Error', 'ERR_NETWORK', config);
      }
      this.onTransition?.();
      if (this.refuseTransitionOnce) {
        this.refuseTransitionOnce = false;
        this.fail(config, 'REQUIREMENT_UNMET', 'That step is blocked.', { blockedBy: ['The governance body is not ready.'] });
      }
      if (this.failTransitionOnce) {
        this.failTransitionOnce = false;
        this.fail(config, 'INTERNAL', 'The server could not do that.');
      }
      const action = this.staffResponse().actions.find((a) => a.transitionId === req.transitionId);
      if (!action?.allowed) this.fail(config, 'REQUIREMENT_UNMET', 'That step is blocked.', { blockedBy: action?.reasons ?? [] });
      if (this.conflictOnTransition || req.expectedVersion !== this.version) this.fail(config, 'CONFLICT', 'Someone else changed this request.', { currentVersion: this.version, entity: 'submission' });
      if (req.transitionId === 'toGovernance') {
        if (!req.governanceBodyId) this.fail(config, 'VALIDATION', 'Pick the governance body.');
        this.stage = 'governance';
        this.answers['gov.body'] = req.governanceBodyId;
      } else if (req.transitionId === 'reopen') {
        if (!req.reason?.trim()) this.fail(config, 'VALIDATION', 'Say why you are reopening it.');
        this.stage = 'assessment';
      } else {
        this.stage = 'decided';
        this.history.push({ id: `h${this.history.length + 1}`, submissionId: this.id, typeId: 'innovation', at: '2026-12-23T10:00:00.000Z', actor: { oid: this.me.oid, name: this.me.name }, action: 'recordDecision', fromStage: 'governance', toStage: 'decided', visibility: 'all' });
      }
      this.version += 1;
      if (this.lostAnswerAfterApplying) {
        this.lostAnswerAfterApplying = false;
        throw new AxiosError('Network Error', 'ERR_NETWORK', config);
      }
      return this.ok(config, { transitionId: req.transitionId, fromStage: 'x', toStage: this.stage, submission: this.staffResponse() });
    }
    if (method === 'PATCH' && /^\/submissions\/[^/]+\/answers$/.test(path)) {
      const req = body as SaveAnswersRequest;
      if (this.failSaveOnce) {
        this.failSaveOnce = false;
        this.fail(config, 'INTERNAL', 'The server could not save that.');
      }
      // As the real server: the stage is judged before the version (policy `saveAnswers`, code WRONG_STAGE, status 409).
      if (this.stage !== 'governance' && !this.me.roles.includes('admin')) this.fail(config, 'WRONG_STAGE', `Answers can't be changed while the request is in "${this.stage === 'decided' ? 'Decided' : this.stage}".`);
      // As the real server: a save is conditional on the version the page saw (409 CONFLICT when the request moved).
      if (req.expectedVersion !== undefined && req.expectedVersion !== this.version) this.fail(config, 'CONFLICT', 'Someone else changed this request.', { currentVersion: this.version, entity: 'submission' });
      for (const [k, v] of Object.entries(req.answers)) {
        if (v === null) delete this.answers[k];
        else this.answers[k] = v;
      }
      this.version += 1;
      return this.ok(config, { version: this.version, updatedAt: '2026-12-05T00:00:00.000Z', savedQuestionIds: Object.keys(req.answers), title: this.title, actions: [] });
    }
    this.fail(config, 'NOT_FOUND', `fake: no route ${method} ${path}`);
  }
}
