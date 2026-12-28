/**
 * An in-test fake of the three staff AI tasks (T23): the domain score, the committee summary and the follow-up
 * questions. It sits in front of whatever adapter is installed (another fake, or nothing) and answers only its own
 * routes; everything else goes on to the adapter it replaced. It never calls a model: a job "finishes" after a few
 * polls and then makes a canned draft. It keeps the server's rules that matter to the screens: only a reviewer of the
 * domain confirms a score (403), a decision carries the version it was read at (409 `CONFLICT`), a draft is
 * confirmed or dropped, and a follow-up is only ever made by deciding a proposal. Test support only.
 */
import type { AiJobErrorCode, CommitteeSummaryResponse, DecideScoreRequest, DecideSummaryRequest, DomainScoreResponse } from '@intake/shared/api/ai';
import { AI_ERROR_MESSAGES, SAMPLE_RUBRIC_BANNER } from '@intake/shared/api/ai';
import type { ApiErrorBody, ErrorCode } from '@intake/shared/api/common';
import { ERROR_STATUS } from '@intake/shared/api/common';
import type { DecideFollowUpRequest, EditFollowUpRequest, FollowUpProposalView, FollowUpsResponse, FollowUpView } from '@intake/shared/api/followUps';
import { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';
import { api } from '../services/api.ts';

export interface AiCall {
  method: string;
  path: string;
  body?: unknown;
}

/** `empty`: the job succeeds but every suggestion was dropped, so no draft exists (suggestionCount 0). */
export type JobOutcome = 'succeeded' | 'empty' | { failed: AiJobErrorCode } | 'unreachable';

const WHEN = '2026-12-05T09:00:00.000Z';

export const sampleScore = (): DomainScoreResponse => ({
  submissionId: 'r1',
  domain: 'security',
  domainLabel: 'Security',
  version: 3,
  rubric: {
    id: 'sample-rubric',
    status: 'sample',
    sampleLabel: SAMPLE_RUBRIC_BANNER,
    scale: { min: 1, max: 5, anchors: { 1: 'Does not meet the need', 3: 'Partly meets the need', 5: 'Fully meets the need' } },
    criteria: [
      { id: 'c1', label: 'Data protection', guidance: 'How well data is protected.', weight: 1 },
      { id: 'c2', label: 'Vendor risk', guidance: 'How risky the vendor is.', weight: 1 },
      { id: 'c3', label: 'Controls', guidance: 'How well access is controlled.', weight: 1 },
    ],
  },
  request: { allowed: true, reasons: [] },
  confirm: { allowed: true, reasons: [] },
});

export const draftScore = (): NonNullable<DomainScoreResponse['draft']> => ({
  suggestionId: 'sg-score-1',
  jobId: 'j1',
  score: 3,
  rationale: 'The idea fits the security need but does not describe where data goes.',
  criteria: [
    { id: 'c1', label: 'Data protection', score: 3, note: 'No patient data is stored.', quote: 'We store nothing about patients.', source: { kind: 'answer', label: 'The problem' } },
    { id: 'c3', label: 'Controls', score: 4, note: 'Access is limited.', quote: 'Only named staff can sign in.', source: { kind: 'document', ref: 'd1', name: 'HECVAT file 1', locator: 'page 2' } },
  ],
  unratedCriterionIds: ['c2'],
  documents: [
    { ref: 'd1', name: 'HECVAT file 1', read: true },
    { ref: 'd2', name: 'Security plan file 1', read: false, note: 'It is a scanned image.' },
  ],
  notReadNotes: ['Security plan file 1 was not read: it is a scanned image.'],
  status: 'pending',
});

export const sampleSummary = (): CommitteeSummaryResponse => ({
  submissionId: 'r1',
  version: 7,
  request: { allowed: true, reasons: [] },
  confirm: { allowed: true, reasons: [] },
});

export const draftSummary = (): NonNullable<CommitteeSummaryResponse['draft']> => ({
  suggestionId: 'sg-sum-1',
  jobId: 'j1',
  text: 'A tablet checklist for discharge. Security and Legal have signed off.',
  quotes: ['A tablet checklist that writes back to the record.'],
  status: 'pending',
});

/** A combined-insights draft (committeeSummary version 2): the version 1 fields plus points, differences and the domains with nothing yet. */
export const insightsDraft = (extra: Record<string, unknown> = {}): NonNullable<CommitteeSummaryResponse['draft']> =>
  ({
    suggestionId: 'sg-ins-1',
    jobId: 'j1',
    status: 'pending',
    version: 2,
    text: 'Security wrote: “Only named staff can sign in.” Legal answered: “A vendor contract is needed.”',
    quotes: ['Only named staff can sign in.', 'A vendor contract is needed.', 'We will start in March.'],
    points: [
      { text: 'Access is limited to named staff.', section: 'signoff:security', quote: 'Only named staff can sign in.' },
      { text: 'A vendor contract is needed.', section: 'door:legal', quote: 'A vendor contract is needed.' },
      { text: 'The team wants to start in March.', section: 'request', quote: 'We will start in March.' },
    ],
    differences: [{ text: 'Legal needs a contract before the March start.', first: { section: 'door:legal', quote: 'A vendor contract is needed.' }, second: { section: 'request', quote: 'We will start in March.' } }],
    nothingYet: [{ domain: 'projectManagement', label: 'Project management' }],
    ...extra,
  }) as NonNullable<CommitteeSummaryResponse['draft']>;

export const proposal = (n: number, extra: Partial<FollowUpProposalView> = {}): FollowUpProposalView => ({
  suggestionId: `sg-fu-${n}`,
  jobId: 'j1',
  label: `Question ${n}: who owns the data?`,
  type: 'longText',
  rationale: `Rationale ${n}: the request does not say who owns the data.`,
  evidence: [{ quote: `Quote ${n}: nurses re-enter the steps.`, source: 'The problem' }],
  status: 'pending',
  ...extra,
});

export const sampleFollowUps = (): FollowUpsResponse => ({
  submissionId: 'r1',
  version: 5,
  maxItems: 5,
  request: { allowed: true, reasons: [] },
  proposals: [],
  followUps: [],
});

export class FakeAiStaffApi {
  calls: AiCall[] = [];
  score: DomainScoreResponse = sampleScore();
  summary: CommitteeSummaryResponse = sampleSummary();
  followUps: FollowUpsResponse = sampleFollowUps();
  /** The draft the next committee-summary job makes (default: the version 1 draft). */
  nextSummaryDraft?: NonNullable<CommitteeSummaryResponse['draft']>;
  /** Runs when a summary confirm raises the request's version, as the server does (summary.ts:107); a test links it to the request's own fake. */
  onRequestMoved?: () => void;
  /** What a job ends in. */
  outcome: JobOutcome = 'succeeded';
  /** The proposals the next follow-up job makes. */
  nextProposals: FollowUpProposalView[] = [proposal(1), proposal(2), proposal(3)];
  /** Polls that answer `running` before the job ends. */
  pollsBeforeDone = 1;
  /** The next request for a job is refused with this. */
  requestError?: { code: ErrorCode; message: string };
  private polls = 0;
  private job?: { task: string };
  private nextFollowUp = 1;
  private previous: typeof api.defaults.adapter;

  install(): void {
    this.previous = api.defaults.adapter;
    api.defaults.adapter = (config) => this.handle(config);
  }
  uninstall(): void {
    if (this.previous !== undefined) api.defaults.adapter = this.previous;
  }
  writes(): AiCall[] {
    return this.calls.filter((c) => c.method !== 'GET');
  }

  private fail(config: InternalAxiosRequestConfig, code: ErrorCode, message: string, extra: Partial<ApiErrorBody['error']> = {}): never {
    const status = ERROR_STATUS[code];
    throw new AxiosError(message, String(status), config, {}, { data: { error: { code, message, ...extra } } satisfies ApiErrorBody, status, statusText: '', headers: {}, config });
  }
  private ok<T>(config: InternalAxiosRequestConfig, data: T, status = 200): AxiosResponse<T> {
    return { data: structuredClone(data), status, statusText: 'OK', headers: {}, config, request: {} };
  }
  private stale(config: InternalAxiosRequestConfig, expected: number, current: number): void {
    if (expected !== current) this.fail(config, 'CONFLICT', 'This changed since you loaded it.', { currentVersion: current, entity: 'submission' });
  }

  private finishJob(): void {
    if (this.job?.task === 'domainScore') this.score.draft = draftScore();
    if (this.job?.task === 'committeeSummary') this.summary.draft = this.nextSummaryDraft ?? draftSummary();
    if (this.job?.task === 'followUps') this.followUps.proposals = this.nextProposals;
  }

  private async handle(config: InternalAxiosRequestConfig): Promise<AxiosResponse> {
    const method = (config.method ?? 'get').toUpperCase();
    const path = (config.url ?? '').replace(/^\/api/, '').split('?')[0] ?? '';
    const body: unknown = typeof config.data === 'string' && config.data ? JSON.parse(config.data) : config.data;
    const mine =
      /^\/submissions\/[^/]+\/ai-jobs(\/[^/]+)?$/.test(path) && (method !== 'POST' || ['domainScore', 'committeeSummary', 'followUps'].includes((body as { task?: string } | undefined)?.task ?? '')) && !(method === 'GET' && this.job === undefined) ||
      /^\/submissions\/[^/]+\/domains\/[^/]+\/score(\/decision)?$/.test(path) ||
      /^\/submissions\/[^/]+\/committee-summary(\/decision)?$/.test(path) ||
      /^\/submissions\/[^/]+\/follow-ups(\/.*)?$/.test(path);
    if (!mine) {
      if (typeof this.previous === 'function') return this.previous(config) as Promise<AxiosResponse>;
      this.fail(config, 'NOT_FOUND', `fake: no route ${method} ${path}`);
    }
    this.calls.push({ method, path, body });

    if (method === 'POST' && /\/ai-jobs$/.test(path)) {
      if (this.outcome === 'unreachable') throw new AxiosError('Network Error', AxiosError.ERR_NETWORK, config, {});
      if (this.requestError) this.fail(config, this.requestError.code, this.requestError.message, { blockedBy: [this.requestError.message] });
      this.job = { task: (body as { task: string }).task };
      this.polls = 0;
      return this.ok(config, { jobId: 'j1', status: 'queued' }, 202);
    }
    if (method === 'GET' && /\/ai-jobs\/[^/]+$/.test(path)) {
      if (this.outcome === 'unreachable') throw new AxiosError('Network Error', AxiosError.ERR_NETWORK, config, {});
      const base = { id: 'j1', task: this.job?.task, createdAt: WHEN };
      if (typeof this.outcome === 'object') return this.ok(config, { ...base, status: 'failed', errorCode: this.outcome.failed, cause: AI_ERROR_MESSAGES[this.outcome.failed] });
      this.polls += 1;
      if (this.polls <= this.pollsBeforeDone) return this.ok(config, { ...base, status: 'running' });
      if (this.outcome === 'empty') return this.ok(config, { ...base, status: 'succeeded', suggestionCount: 0, dropped: 2 });
      this.finishJob();
      return this.ok(config, { ...base, status: 'succeeded', suggestionCount: 1, dropped: 0 });
    }

    if (/\/score$/.test(path) && method === 'GET') return this.ok(config, this.score);
    if (/\/score\/decision$/.test(path) && method === 'POST') {
      const req = body as DecideScoreRequest;
      if (!this.score.confirm.allowed) this.fail(config, 'FORBIDDEN', 'Only a reviewer of Security confirms this score.');
      this.stale(config, req.expectedVersion, this.score.version);
      const d = this.score.draft;
      if (!d || d.suggestionId !== req.suggestionId) this.fail(config, 'CONFLICT', 'That draft was already dealt with.', { currentVersion: this.score.version });
      delete this.score.draft;
      if (req.decision !== 'reject') {
        this.score.version += 1; // the server writes the review for accept and edit only (review/score.ts); a reject leaves the version as it is
        const rubric = this.score.rubric;
        this.score.confirmed = {
          score: req.decision === 'edit' ? (req.editedScore ?? d.score) : d.score,
          rationale: req.decision === 'edit' ? (req.editedRationale ?? d.rationale) : d.rationale,
          rubricId: rubric?.id ?? 'sample-rubric',
          ...(rubric?.sampleLabel ? { sampleLabel: rubric.sampleLabel } : {}),
          confirmedBy: 'Rae Security',
          confirmedAt: WHEN,
          edited: req.decision === 'edit',
          criteria: d.criteria,
        };
      }
      return this.ok(config, this.score);
    }

    if (/\/committee-summary$/.test(path) && method === 'GET') return this.ok(config, this.summary);
    if (/\/committee-summary\/decision$/.test(path) && method === 'POST') {
      const req = body as DecideSummaryRequest;
      this.stale(config, req.expectedVersion, this.summary.version);
      const d = this.summary.draft;
      if (!d || d.suggestionId !== req.suggestionId) this.fail(config, 'CONFLICT', 'That draft was already dealt with.', { currentVersion: this.summary.version });
      const { suggestionId: _s, jobId: _j, status: _st, ...structure } = d;
      void [_s, _j, _st];
      delete this.summary.draft;
      if (req.decision !== 'reject') {
        this.summary.version += 1; // summary.ts:107 raises the request for accept and edit only
        this.onRequestMoved?.();
      }
      if (req.decision !== 'reject') this.summary.confirmed = { ...(req.decision === 'accept' ? structure : {}), text: req.decision === 'edit' ? (req.editedText ?? d.text) : d.text, confirmedBy: 'Bea Lin', confirmedAt: WHEN, edited: req.decision === 'edit' };
      return this.ok(config, this.summary);
    }

    if (/\/follow-ups$/.test(path) && method === 'GET') return this.ok(config, this.followUps);
    const dec = /\/follow-ups\/proposals\/([^/]+)\/decision$/.exec(path);
    if (dec && method === 'POST') {
      const req = body as DecideFollowUpRequest;
      this.stale(config, req.expectedVersion, this.followUps.version);
      const p = this.followUps.proposals.find((x) => x.suggestionId === decodeURIComponent(dec[1] ?? ''));
      if (!p) this.fail(config, 'CONFLICT', 'That proposal was already dealt with.', { currentVersion: this.followUps.version });
      this.followUps.proposals = this.followUps.proposals.filter((x) => x !== p);
      this.followUps.version += 1;
      if (req.decision !== 'reject') {
        const e = req.edited;
        const f: FollowUpView = {
          id: `fu.${this.nextFollowUp++}`,
          label: e?.label ?? p.label,
          ...(e ? (e.help ? { help: e.help } : {}) : p.help ? { help: p.help } : {}),
          type: e?.type ?? p.type,
          status: 'approved',
          rationale: p.rationale,
          editedByAnalyst: req.decision === 'edit',
          approvedBy: 'Bea Lin',
          approvedAt: WHEN,
        };
        this.followUps.followUps.push(f);
      }
      return this.ok(config, this.followUps);
    }
    const withdraw = /\/follow-ups\/([^/]+)\/withdraw$/.exec(path);
    if (withdraw && method === 'POST') {
      const req = body as { expectedVersion: number };
      this.stale(config, req.expectedVersion, this.followUps.version);
      const f = this.followUps.followUps.find((x) => x.id === decodeURIComponent(withdraw[1] ?? ''));
      if (!f) this.fail(config, 'NOT_FOUND', 'That follow-up was not found.');
      if (f.status !== 'approved') this.fail(config, 'REQUIREMENT_UNMET', 'It was already sent, so it cannot be withdrawn.');
      this.followUps.followUps = this.followUps.followUps.filter((x) => x.id !== f.id);
      this.followUps.version += 1;
      return this.ok(config, this.followUps);
    }
    const edit = /\/follow-ups\/([^/]+)$/.exec(path);
    if (edit && method === 'PATCH') {
      const req = body as EditFollowUpRequest;
      this.stale(config, req.expectedVersion, this.followUps.version);
      const f = this.followUps.followUps.find((x) => x.id === decodeURIComponent(edit[1] ?? ''));
      if (!f) this.fail(config, 'NOT_FOUND', 'That follow-up was not found.');
      if (f.status !== 'approved') this.fail(config, 'REQUIREMENT_UNMET', 'It was already sent, so it cannot be changed.');
      Object.assign(f, { label: req.label, type: req.type, editedByAnalyst: true });
      this.followUps.version += 1;
      return this.ok(config, this.followUps);
    }
    return this.fail(config, 'NOT_FOUND', `fake: no AI route ${method} ${path}`);
  }
}
