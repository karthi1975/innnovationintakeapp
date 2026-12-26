/**
 * An in-test fake of the submitter API, installed as the axios adapter of the app's one client, so
 * services, hooks, pages and the real autosave all run against it. It honours `expectedVersion`
 * (409 with `currentVersion` and `currentAnswers`), validates answers with the shared engine (400 with
 * `fieldErrors`), enforces the `submit` requirement, assigns a reference, and can be told to fail.
 * Test support only: nothing in the app imports it.
 */
import type { ApiErrorBody, ErrorCode } from '@intake/shared/api/common';
import { ERROR_STATUS } from '@intake/shared/api/common';
import type { MeResponse } from '@intake/shared/api/me';
import type { SponsorListDto } from '@intake/shared/api/sponsors';
import type { SaveAnswersRequest, SubmissionListItem, SubmitterSubmissionResponse, TransitionRequest } from '@intake/shared/api/submissions';
import type { DefinitionResponse, SubmitterDefinition, TypeSummary } from '@intake/shared/api/types';
import { INNOVATION_DEFINITION } from '@intake/shared/definitions/seed/index';
import type { AiJobErrorCode, AiSuggestionResponse, DecideSuggestionsBatchRequest, DecideSuggestionsBatchResponse, SkippedSuggestion } from '@intake/shared/api/ai';
import { aiErrorMessage } from '@intake/shared/api/ai';
import type { AnswerValue, Definition } from '@intake/shared/definitions/types';
import { isAnswered, isQuestionVisible, sameValue, validateAnswer, validateFollowUpAnswer, viewComplete } from '@intake/shared/engine/answers/index';
import { AI_PROVENANCE_EDITED_LABEL, AI_PROVENANCE_LABEL, FOLLOW_UP_LABEL, type SubmitterView } from '@intake/shared/policy/project';
import { projectDefinitionForSubmitter } from '@intake/shared/policy/projectDefinition';
import { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { api } from '../services/api.ts';

export interface FakeSubmission {
  id: string;
  typeId: string;
  version: number;
  stage: string;
  answers: Record<string, AnswerValue>;
  reference?: string;
  assigneeName?: string;
  ownerName: string;
  updatedAt: string;
  /** The definition version the request is pinned to. */
  definitionVersion?: number;
  /** Answer reads of this request with 403 (it is someone else's). */
  forbidden?: boolean;
  /** The server's provenance line for answers that came from an AI suggestion. */
  provenance?: Record<string, string>;
  /** History events, oldest first (the request page's history is paged from here). */
  history?: SubmitterView['history'];
  infoRequest?: { message: string; askedQuestionIds: string[]; askedBy: string; at: string };
  /** Follow-up questions the analyst sent with the request for information (only sent ones are ever here). */
  followUps?: { id: string; label: string; type: 'longText' | 'yesNo' | 'singleChoice'; help?: string; options?: { id: string; label: string }[] }[];
  /** Follow-ups answered for an earlier request for information (read-only on the answering page). */
  answeredEarlier?: { id: string; label: string; type: 'longText' | 'yesNo' | 'singleChoice'; help?: string; options?: { id: string; label: string }[] }[];
  /** Confirmed scores and the confirmed summary, as the submitter reads them. */
  scores?: SubmitterView['scores'];
  committeeSummary?: string;
  committeeSummaryOutdated?: boolean;
  /** The definition has no rubric / no committee-summary task (a front-door request): the page shows neither panel. */
  noScores?: boolean;
  noCommitteeSummary?: boolean;
  /** What each routed IT domain did, as the submitter reads it. */
  domainReviews?: SubmitterView['domainReviews'];
  /** Which IT domains the answers routed, each with the reason, as the submitter reads them. */
  routing?: SubmitterView['routing'];
  /** The recorded governance decision (the answers of the decision form). */
  decision?: NonNullable<SubmitterView['decision']>['answers'];
  /** The label of the governance body that has the request (D-100). */
  governanceBody?: string;
  /** The owner's door items as the view sends them (`view.doors`). */
  doors?: SubmitterView['doors'];
  /** The optional fields the list sends for a request (S20): progress, questionCount, decision, governanceBody. */
  listExtra?: Partial<Pick<SubmissionListItem, 'progress' | 'questionCount' | 'decision' | 'governanceBody' | 'askedBy'>>;
  /** The instant the request came to its stage (the list's `stageEnteredAt`). Default: when it was last changed. */
  stageEnteredAt?: string;
  /** What the request page's view sends as `stageEnteredAt` (the same value as the list row's, after an Undo too). */
  viewStageEnteredAt?: string;
  /** What the view sends of the rounds before the open one (D-101). */
  earlierInfo?: SubmitterView['earlierInfo'];
}

/** Every required round 1 answer (a draft with these can be sent). */
export const COMPLETE_ROUND1: Record<string, AnswerValue> = {
  'basics.title': 'Bedside discharge checklist',
  'strat.problem': 'Nurses re-enter the same discharge steps in three systems.',
  'basics.description': 'A tablet checklist that writes back to the record.',
  'basics.beneficiaries': 'Inpatient nurses and discharge planners.',
  'strat.sponsor': { sponsorId: 'sp-1', displayName: 'Maria Gomez', mail: 'm.gomez@example.org', title: 'Director of Nursing Informatics', department: 'Nursing Informatics' },
  'basics.usesAI': false,
  'basics.involvesPHI': false,
};

/** The part of the definition a submitter is sent: the views they answer, those views' questions, the stage labels. */
export function submitterDefinition(def: Definition = INNOVATION_DEFINITION): SubmitterDefinition {
  if (def !== INNOVATION_DEFINITION) return projectDefinitionForSubmitter(def); // the real projection, as the server sends it
  const views = INNOVATION_DEFINITION.views.filter((v) => ['round1', 'infoResponse'].includes(v.id));
  const ids = new Set(views.flatMap((v) => v.questionIds));
  return {
    typeId: INNOVATION_DEFINITION.typeId,
    version: INNOVATION_DEFINITION.version,
    sections: INNOVATION_DEFINITION.sections,
    questions: INNOVATION_DEFINITION.questions
      .filter((q) => ids.has(q.id))
      .map((q) => {
        const { source, ...rest } = q;
        void source;
        return rest;
      }),
    views,
    stages: INNOVATION_DEFINITION.workflow.stages.map(({ id, label, kind }) => ({ id, label, kind })),
  };
}

export interface FakeCall {
  method: string;
  path: string;
  body?: unknown;
}

const TYPES: TypeSummary[] = [
  {
    id: 'innovation',
    label: 'Innovation',
    description: 'An idea for a new product, service or improvement.',
    referencePrefix: 'INN',
    order: 1,
    publishedVersion: 1,
    startable: true,
    aiDraft: true,
  },
  { id: 'legal', label: 'Legal', description: '', referencePrefix: 'LGL', order: 4, publishedVersion: null, startable: false, aiDraft: false },
];

export class FakeSubmissionApi {
  /** The published definition the fake serves (as the submitter projection) and validates against; Innovation unless a test sets another. */
  def: Definition = INNOVATION_DEFINITION;
  submissions = new Map<string, FakeSubmission>();
  calls: FakeCall[] = [];
  /** A refusal the next `submit` answers with, as the server does when a check has no answer (`CHECKS_UNANSWERED`). */
  submitRefusal: { code: string; message: string } | undefined;
  types: TypeSummary[] = TYPES;
  me: MeResponse = {
    oid: 'sam',
    email: 'sam@example.org',
    name: 'Sam Ortiz',
    roles: ['submitter'],
    domains: [],
    capabilities: { scoringAvailable: false, attachmentsAvailable: false, phiWarning: true },
  };
  /** The next answer saves fail like a dropped connection (counts down). `Infinity` = until reset. */
  failSaves = 0;
  failSavesWith: 'network' | 'server' | 'unauthorized' = 'network';
  /**
   * The next saves are written on the server but their reply never arrives (a dropped connection after the write).
   * Counts down; the client sees a network failure while the server already holds the answers and the new version.
   */
  loseReplies = 0;
  /** When set, saves wait for it before answering (to see "Saving…"). */
  hold: Promise<void> | null = null;
  /** When set, reading one request waits for it (to see the page before its read is back). */
  holdGet: Promise<void> | null = null;
  /** The next list or get fails (counts down): with a server error, or like a dropped connection. */
  /** Acts as the newer server: the first page of `GET /submissions?scope=mine` carries `needsYou` and `needsYouMore`. */
  serverNeedsYou = false;
  /** With `serverNeedsYou`: the server says there may be more, and sends no rows (it did not find any among the newest). */
  serverNeedsYouMoreOnly = false;
  failReads = 0;
  failReadsWith: 'server' | 'network' = 'server';
  /** Reads of one request (`GET /submissions/{id}`) fail while this is true, whatever `failReads` says. */
  failDetailReads = false;
  /** The AI routes. Set `suggestions` and `job` to script a run; `requestError` fails the POST. */
  ai: {
    job: ('queued' | 'running' | 'succeeded' | { failed: AiJobErrorCode })[];
    suggestions: AiSuggestionResponse[];
    requestError?: { code: 'JOB_ALREADY_RUNNING' | 'VALIDATION' | 'SERVICE_UNAVAILABLE'; message: string };
    unreachable?: boolean;
    /** Reading the suggestion list takes this long (a slow refresh after Use). */
    suggestionsDelayMs?: number;
  } = { job: ['running', 'succeeded'], suggestions: [] };
  /** The approved sponsor list the sponsor question offers; the default holds the sponsor of `COMPLETE_ROUND1`. `'fail'` answers 500. */
  sponsors: SponsorListDto | 'fail' = {
    items: [{ id: 'sp-1', name: 'Maria Gomez', email: 'm.gomez@example.org', department: 'Nursing Informatics', title: 'Director of Nursing Informatics' }],
    contact: null,
  };
  nextId = 1;
  nextReference = 7;

  private previous: typeof api.defaults.adapter;

  install(): void {
    this.previous = api.defaults.adapter;
    api.defaults.adapter = (config) => this.handle(config);
  }
  uninstall(): void {
    if (this.previous !== undefined) api.defaults.adapter = this.previous;
  }

  /** Seeds a draft owned by the signed-in person. */
  addDraft(answers: Record<string, AnswerValue> = {}, id = `s${this.nextId++}`): FakeSubmission {
    const s: FakeSubmission = { id, typeId: this.def.typeId, version: 1, stage: 'draft', answers: { ...answers }, ownerName: this.me.name, updatedAt: new Date().toISOString() };
    this.submissions.set(id, s);
    return s;
  }
  add(partial: Partial<FakeSubmission> & { id: string }): FakeSubmission {
    const s: FakeSubmission = {
      typeId: this.def.typeId,
      version: 1,
      stage: 'draft',
      ownerName: this.me.name,
      updatedAt: new Date().toISOString(),
      ...partial,
      answers: { ...partial.answers },
    };
    this.submissions.set(s.id, s);
    return s;
  }
  /** Someone else changes answers on the server: the version moves on, so the next save is stale. */
  externalEdit(id: string, answers: Record<string, AnswerValue>): void {
    const s = this.must(id);
    Object.assign(s.answers, answers);
    s.version += 1;
  }
  patches(): FakeCall[] {
    return this.calls.filter((c) => c.method === 'PATCH');
  }

  private must(id: string): FakeSubmission {
    const s = this.submissions.get(id);
    if (!s) throw new Error(`fake: no submission ${id}`);
    return s;
  }

  private stageLabel(id: string): string {
    return this.def.workflow.stages.find((s) => s.id === id)?.label ?? id;
  }

  /** One page of a list the way the server pages it: `limit`, an opaque `cursor` (here an offset), and a `total`. */
  private page<T>(all: T[], config: InternalAxiosRequestConfig): { items: T[]; cursor?: string; total: number } {
    const params = (config.params ?? {}) as { limit?: number; cursor?: string };
    const limit = params.limit ?? 50;
    const start = params.cursor ? Number(params.cursor) : 0;
    const items = all.slice(start, start + limit);
    const next = start + limit < all.length ? String(start + limit) : undefined;
    return { items, ...(next ? { cursor: next } : {}), total: all.length };
  }

  private listItem(s: FakeSubmission): SubmissionListItem {
    const title = typeof s.answers['basics.title'] === 'string' ? s.answers['basics.title'] : '';
    return {
      id: s.id,
      typeId: s.typeId,
      ...(s.reference ? { reference: s.reference } : {}),
      title,
      stage: { id: s.stage, label: this.stageLabel(s.stage) },
      ...(s.assigneeName ? { assigneeName: s.assigneeName } : {}),
      stageEnteredAt: s.stageEnteredAt ?? s.updatedAt,
      ...(s.stage === 'moreInfo' && s.infoRequest?.askedBy ? { askedBy: s.infoRequest.askedBy } : {}),
      updatedAt: s.updatedAt,
      definitionVersion: s.definitionVersion ?? this.def.version,
      ...(s.listExtra ?? {}),
    };
  }

  response(s: FakeSubmission): SubmitterSubmissionResponse {
    const stage = this.def.workflow.stages.find((x) => x.id === s.stage);
    const flow = this.def.workflow.stages.filter((x) => x.kind !== 'terminal' || x.id === s.stage);
    const at = flow.findIndex((x) => x.id === s.stage);
    const complete = viewComplete(this.def, 'round1', s.answers);
    const view: SubmitterView = {
      id: s.id,
      ...(s.reference ? { reference: s.reference } : {}),
      title: typeof s.answers['basics.title'] === 'string' ? s.answers['basics.title'] : '',
      typeId: s.typeId,
      stage: { id: s.stage, label: stage?.label ?? s.stage },
      whatHappensNext: stage?.whatHappensNext ?? '',
      stageStrip: flow.map((x, i) => ({ id: x.id, label: x.label, state: i < at ? 'done' : i === at ? 'current' : 'upcoming' })),
      owner: { name: s.ownerName },
      ...(s.assigneeName ? { assignee: { name: s.assigneeName } } : {}),
      answers: Object.fromEntries(Object.entries(s.answers).map(([k, value]) => [k, { value, ...(s.provenance?.[k] ? { provenance: s.provenance[k] } : {}) }])),
      routing: s.routing ?? [],
      resolvedMisrouteFlags: [],
      ...(s.infoRequest
        ? {
            infoRequest: {
              ...s.infoRequest,
              followUps: (s.followUps ?? []).map((f) => ({ ...f, note: FOLLOW_UP_LABEL, ...(s.answers[f.id] !== undefined ? { answer: s.answers[f.id] as never } : {}) })),
              answeredEarlier: (s.answeredEarlier ?? []).map((f) => ({
                ...f,
                note: FOLLOW_UP_LABEL,
                ...(s.answers[f.id] !== undefined ? { answer: s.answers[f.id] as never } : {}),
              })),
            },
          }
        : {}),
      ...(s.committeeSummary ? { committeeSummary: s.committeeSummary } : {}),
      ...(s.committeeSummary && s.committeeSummaryOutdated
        ? { committeeSummaryOutdated: true as const, committeeSummaryOutdatedLabel: 'Confirmed before the answers changed' }
        : {}),
      ...(s.noScores ? { noScores: true as const } : {}),
      ...(s.noCommitteeSummary ? { noCommitteeSummary: true as const } : {}),
      ...(s.governanceBody ? { governanceBody: s.governanceBody } : {}),
      ...(s.doors ? { doors: s.doors } : {}),
      ...(s.earlierInfo ? { earlierInfo: s.earlierInfo } : {}),
      // As the server has it: the instant it came to the stage (here the last move into it in the history, when there is one).
      stageEnteredAt: s.viewStageEnteredAt ?? s.stageEnteredAt ?? (s.history ?? []).findLast((e) => e.toStage === s.stage)?.at ?? s.updatedAt,
      domainReviews: s.domainReviews ?? [],
      scores: s.scores ?? [],
      attachments: [],
      history: s.history ?? [],
      ...(s.decision
        ? {
            decision: {
              answers: s.decision,
              fields: this.def.questions
                .filter((q) => q.id in s.decision!)
                .map((q) => ({ id: q.id, label: q.label, ...(q.options ? { options: q.options.map((o) => ({ id: o.id, label: o.label })) } : {}) })),
            },
          }
        : {}),
    };
    const actions: SubmitterSubmissionResponse['actions'] =
      s.stage === 'draft'
        ? [{ transitionId: 'submit', label: 'Send', allowed: complete.complete, reasons: complete.missing.map((m) => m.message), reason: 'none' }]
        : s.stage === 'moreInfo'
          ? [
              {
                transitionId: 'respondInfo',
                label: 'Send my answers',
                allowed: typeof s.answers['info.response'] === 'string' && (s.followUps ?? []).every((f) => isAnswered(s.answers[f.id])),
                reasons: [],
                reason: 'none',
              },
            ]
          : // As the server has it: the steps of the requester are always listed, and say that this is not their stage.
            ['submit', 'respondInfo'].map((transitionId) => ({ transitionId, label: transitionId, allowed: false, code: 'WRONG_STAGE' as const, reasons: ['Not available now.'], reason: 'none' as const }));
    return {
      audience: 'submitter',
      version: s.version,
      definitionVersion: s.definitionVersion ?? this.def.version,
      editableViewIds: s.stage === 'draft' ? ['round1'] : s.stage === 'moreInfo' ? ['round1', 'infoResponse'] : [],
      actions,
      view,
      decisionSeen: false,
    };
  }

  private fail(config: InternalAxiosRequestConfig, code: ErrorCode, message: string, extra: Partial<ApiErrorBody['error']> = {}): never {
    const status = ERROR_STATUS[code];
    const body: ApiErrorBody = { error: { code, message, ...extra } };
    throw new AxiosError(message, String(status), config, {}, { data: body, status, statusText: '', headers: {}, config });
  }

  private ok<T>(config: InternalAxiosRequestConfig, data: T, status = 200) {
    return { data, status, statusText: 'OK', headers: {}, config, request: {} };
  }

  private async handle(config: InternalAxiosRequestConfig) {
    const method = (config.method ?? 'get').toUpperCase();
    const path = (config.url ?? '').replace(/^\/api/, '').split('?')[0] ?? '';
    const body: unknown = typeof config.data === 'string' && config.data ? JSON.parse(config.data) : config.data;
    this.calls.push({ method, path, body });

    if (method === 'GET' && path === '/me') return this.ok(config, this.me);
    if (method === 'GET' && path === '/sponsors') {
      if (this.sponsors === 'fail') this.fail(config, 'INTERNAL', 'The sponsor list could not be read.');
      return this.ok(config, this.sponsors);
    }
    if (method === 'GET' && path === '/types') return this.ok(config, { items: this.types });
    const def = /^\/types\/([^/]+)\/definitions\/(\d+)$/.exec(path);
    if (method === 'GET' && def) {
      if (def[1] !== this.def.typeId || Number(def[2]) !== this.def.version) this.fail(config, 'NOT_FOUND', 'That was not found.');
      const res: DefinitionResponse = { typeId: this.def.typeId, version: this.def.version, audience: 'submitter', definition: submitterDefinition(this.def) };
      return this.ok(config, res);
    }

    if (method === 'GET' && path === '/submissions') {
      if (this.failReads > 0) {
        this.failReads -= 1;
        this.fail(config, 'INTERNAL', 'The list could not be read.');
      }
      const all = [...this.submissions.values()].map((s) => this.listItem(s));
      const page = this.page(all, config);
      if (this.serverNeedsYou && !((config.params ?? {}) as { cursor?: string }).cursor) {
        // What the server now adds to the first page: the caller's drafts and asked requests that are not on it (newest first, at most 50).
        const onPage = new Set(page.items.map((i) => i.id));
        const extra = all.filter((i) => !onPage.has(i.id) && (i.stage.id === 'draft' || i.stage.id === 'moreInfo')).reverse();
        if (this.serverNeedsYouMoreOnly) return this.ok(config, { ...page, needsYouMore: true });
        return this.ok(config, { ...page, ...(extra.length > 0 ? { needsYou: extra.slice(0, 50) } : {}), ...(extra.length > 50 ? { needsYouMore: true } : {}) });
      }
      return this.ok(config, page);
    }
    if (method === 'POST' && path === '/submissions') {
      const req = body as { typeId: string };
      if (!this.types.find((t) => t.id === req.typeId)?.startable) this.fail(config, 'TYPE_NOT_AVAILABLE', 'This request type cannot be started yet.');
      const s = this.addDraft();
      return this.ok(config, this.response(s), 201);
    }

    const hist = /^\/submissions\/([^/]+)\/history$/.exec(path);
    if (method === 'GET' && hist) {
      const owner = this.submissions.get(decodeURIComponent(hist[1] ?? ''));
      if (!owner) this.fail(config, 'NOT_FOUND', 'That request was not found.');
      return this.ok(config, { audience: 'submitter', ...this.page(owner.history ?? [], config) });
    }

    const aiRoute = /^\/submissions\/([^/]+)\/(ai-jobs|ai-suggestions)(?:\/([^/]+))?(?:\/(decision))?$/.exec(path);
    if (aiRoute) return this.handleAi(config, method, decodeURIComponent(aiRoute[1] ?? ''), aiRoute[2] ?? '', aiRoute[3], aiRoute[4], body);

    const m = /^\/submissions\/([^/]+)(?:\/(answers|transitions|seen))?$/.exec(path);
    if (!m) this.fail(config, 'NOT_FOUND', `fake: no route ${method} ${path}`);
    const id = decodeURIComponent(m[1] ?? '');
    const sub = this.submissions.get(id);
    if (!sub) this.fail(config, 'NOT_FOUND', 'That request was not found.');

    if (sub.forbidden) this.fail(config, 'FORBIDDEN', 'You can only see requests you submitted.');
    if (method === 'GET' && !m[2]) {
      if (this.failDetailReads) throw new AxiosError('Network Error', AxiosError.ERR_NETWORK, config, {});
      if (this.failReads > 0) {
        this.failReads -= 1;
        if (this.failReadsWith === 'network') throw new AxiosError('Network Error', AxiosError.ERR_NETWORK, config, {});
        this.fail(config, 'INTERNAL', 'The request could not be read.');
      }
      if (this.holdGet) await this.holdGet;
      return this.ok(config, this.response(sub));
    }

    if (method === 'PATCH' && m[2] === 'answers') {
      if (this.hold) await this.hold;
      if (this.failSaves > 0) {
        this.failSaves -= 1;
        if (this.failSavesWith === 'network') throw new AxiosError('Network Error', AxiosError.ERR_NETWORK, config, {});
        if (this.failSavesWith === 'unauthorized') this.fail(config, 'UNAUTHENTICATED', 'Sign in again.');
        this.fail(config, 'INTERNAL', 'Something went wrong on our side.');
      }
      const req = body as SaveAnswersRequest;
      const view = this.def.views.find((v) => v.id === req.viewId);
      const fieldErrors: Record<string, string[]> = {};
      for (const [qid, value] of Object.entries(req.answers)) {
        const fu = sub.followUps?.find((f) => f.id === qid);
        if (fu && req.viewId === 'infoResponse') {
          if (value !== null) {
            const r = validateFollowUpAnswer({ id: fu.id, label: fu.label, type: fu.type, options: fu.options }, value);
            if (!r.ok) fieldErrors[qid] = [r.message];
          }
          continue;
        }
        const q = this.def.questions.find((x) => x.id === qid);
        if (!q || !view?.questionIds.includes(qid)) fieldErrors[qid] = ['This question is not part of this form.'];
        else if (value !== null) {
          const r = validateAnswer(q, value);
          if (!r.ok) fieldErrors[qid] = [r.message];
        }
      }
      if (Object.keys(fieldErrors).length > 0) this.fail(config, 'VALIDATION', 'Some answers need fixing.', { fieldErrors });
      if (req.expectedVersion !== sub.version) {
        const currentAnswers: Record<string, AnswerValue | null> = {};
        for (const [qid, value] of Object.entries(req.answers)) {
          const cur = sub.answers[qid];
          if (!sameValue(cur, value ?? undefined)) currentAnswers[qid] = cur ?? null;
        }
        this.fail(config, 'CONFLICT', 'Someone else changed this request.', { currentVersion: sub.version, currentAnswers, entity: 'submission' });
      }
      const saved: string[] = [];
      for (const [qid, value] of Object.entries(req.answers)) {
        const cur = sub.answers[qid];
        if (value === null) {
          if (cur !== undefined) {
            delete sub.answers[qid];
            saved.push(qid);
          }
        } else if (!sameValue(cur, value)) {
          sub.answers[qid] = value;
          saved.push(qid);
        }
      }
      if (saved.length > 0) {
        sub.version += 1;
        sub.updatedAt = new Date().toISOString();
      }
      if (this.loseReplies > 0) {
        this.loseReplies -= 1;
        throw new AxiosError('Network Error', AxiosError.ERR_NETWORK, config, {});
      }
      const r = this.response(sub);
      return this.ok(config, { version: sub.version, updatedAt: sub.updatedAt, savedQuestionIds: saved, title: r.view.title, actions: r.actions });
    }

    if (method === 'POST' && m[2] === 'transitions') {
      const req = body as TransitionRequest;
      if (req.expectedVersion !== sub.version) this.fail(config, 'CONFLICT', 'Someone else changed this request.', { currentVersion: sub.version });
      const from = sub.stage;
      if (req.transitionId === 'submit') {
        if (from !== 'draft') this.fail(config, 'WRONG_STAGE', 'This request has already been sent.');
        if (this.submitRefusal) this.fail(config, this.submitRefusal.code as ErrorCode, this.submitRefusal.message);
        const c = viewComplete(this.def, 'round1', sub.answers);
        if (!c.complete) this.fail(config, 'REQUIREMENT_UNMET', 'Some questions still need an answer.', { blockedBy: c.missing.map((x) => x.message) });
        sub.stage = 'triage';
        sub.reference = `INN-2026-${String(this.nextReference++).padStart(4, '0')}`;
        sub.assigneeName = 'Bea Lin';
      } else if (req.transitionId === 'respondInfo') {
        if (from !== 'moreInfo') this.fail(config, 'WRONG_STAGE', 'There is nothing to answer.');
        // As the server has it: the step needs round 1 whole as well as the reply (R5).
        const round1 = viewComplete(this.def, 'round1', sub.answers);
        if (!round1.complete) this.fail(config, 'REQUIREMENT_UNMET', 'Some questions still need an answer.', { blockedBy: round1.missing.map((x) => x.message) });
        if (typeof sub.answers['info.response'] !== 'string' || !(sub.followUps ?? []).every((f) => isAnswered(sub.answers[f.id])))
          this.fail(config, 'REQUIREMENT_UNMET', 'Answer the question first.', { blockedBy: ['Answer "Your response" to continue.'] });
        sub.stage = 'triage';
        // As the server has it: the ask stays on the request after the reply, and the reply is an event of its history.
        sub.history = [
          ...(sub.history ?? []),
          {
            id: `h${(sub.history?.length ?? 0) + 1}`,
            at: new Date().toISOString(),
            actor: 'You',
            action: 'respondInfo',
            label: 'You answered',
            fromStage: 'moreInfo',
            toStage: 'triage',
          },
        ];
      } else this.fail(config, 'UNPROCESSABLE', 'This step is not available yet.');
      sub.version += 1;
      return this.ok(config, {
        transitionId: req.transitionId,
        fromStage: from,
        toStage: sub.stage,
        ...(sub.reference ? { reference: sub.reference } : {}),
        submission: this.response(sub),
      });
    }

    if (method === 'POST' && m[2] === 'seen') return this.ok(config, { version: sub.version, decisionSeenAt: new Date().toISOString() });
    return this.fail(config, 'NOT_FOUND', `fake: no route ${method} ${path}`);
  }

  private async handleAi(config: InternalAxiosRequestConfig, method: string, id: string, area: string, sub: string | undefined, decision: string | undefined, body: unknown) {
    if (this.ai.unreachable) throw new AxiosError('Network Error', AxiosError.ERR_NETWORK, config, {});
    const s = this.submissions.get(id);
    if (!s) this.fail(config, 'NOT_FOUND', 'That request was not found.');
    if (area === 'ai-jobs' && method === 'POST') {
      if (this.ai.requestError)
        this.fail(
          config,
          this.ai.requestError.code,
          this.ai.requestError.message,
          this.ai.requestError.code === 'VALIDATION' ? { fieldErrors: { narrative: [this.ai.requestError.message] } } : {},
        );
      return this.ok(config, { jobId: 'j1', status: 'queued' }, 202);
    }
    if (area === 'ai-jobs' && method === 'GET') {
      const step = this.ai.job.length > 1 ? this.ai.job.shift()! : this.ai.job[0]!;
      const base = { id: sub ?? 'j1', task: 'prefill', createdAt: new Date().toISOString() };
      if (typeof step === 'object') return this.ok(config, { ...base, status: 'failed', errorCode: step.failed, cause: aiErrorMessage(step.failed) });
      return this.ok(config, { ...base, status: step, ...(step === 'succeeded' ? { suggestionCount: this.ai.suggestions.length, dropped: 0 } : {}) });
    }
    if (area === 'ai-suggestions' && method === 'GET') {
      if (this.ai.suggestionsDelayMs) await new Promise((r) => setTimeout(r, this.ai.suggestionsDelayMs));
      return this.ok(config, { items: this.ai.suggestions });
    }
    if (area === 'ai-suggestions' && method === 'POST' && sub === 'decisions') return this.ok(config, this.decideMany(config, s, body as DecideSuggestionsBatchRequest));
    if (area === 'ai-suggestions' && decision === 'decision') {
      const req = body as { decision: 'accept' | 'edit' | 'reject'; editedValue?: AnswerValue; expectedVersion?: number; replaceExisting?: boolean };
      const sg = this.ai.suggestions.find((x) => x.id === sub);
      if (!sg) this.fail(config, 'NOT_FOUND', 'That suggestion was not found.');
      if (req.decision !== 'reject') {
        if (req.expectedVersion !== s.version) this.fail(config, 'CONFLICT', 'Someone else changed this request.', { currentVersion: s.version, currentAnswers: {} });
        if (s.answers[sg.questionId] !== undefined && !req.replaceExisting && !sameValue(s.answers[sg.questionId], req.editedValue ?? sg.proposedValue)) {
          this.fail(config, 'WOULD_OVERWRITE', 'You already answered this question.');
        }
        const value = req.decision === 'edit' ? req.editedValue : sg.proposedValue;
        if (value !== undefined && !sameValue(s.answers[sg.questionId], value)) {
          s.answers[sg.questionId] = value;
          s.version += 1;
        }
      }
      sg.status = req.decision === 'accept' ? 'accepted' : req.decision === 'edit' ? 'edited' : 'rejected';
      if (req.decision !== 'reject') s.provenance = { ...s.provenance, [sg.questionId]: req.decision === 'edit' ? AI_PROVENANCE_EDITED_LABEL : AI_PROVENANCE_LABEL };
      return this.ok(config, { version: s.version, suggestion: sg });
    }
    return this.fail(config, 'NOT_FOUND', `fake: no AI route ${method}`);
  }

  /** The batch route ("Accept all", D-53): all-or-nothing on the version, each decision applied or skipped with a reason. */
  private decideMany(config: InternalAxiosRequestConfig, s: FakeSubmission, req: DecideSuggestionsBatchRequest): DecideSuggestionsBatchResponse {
    if (req.expectedVersion !== s.version) this.fail(config, 'CONFLICT', 'Someone else changed this request.', { currentVersion: s.version, currentAnswers: {} });
    const applied: AiSuggestionResponse[] = [];
    const skipped: SkippedSuggestion[] = [];
    const seen = new Set<string>();
    const accepting: AiSuggestionResponse[] = [];
    const next: Record<string, AnswerValue> = { ...s.answers };
    for (const d of req.decisions) {
      const sg = this.ai.suggestions.find((x) => x.id === d.suggestionId);
      if (!sg) {
        skipped.push({ suggestionId: d.suggestionId, reason: 'invalid' });
        continue;
      }
      if (sg.status !== 'pending' || seen.has(sg.id)) {
        skipped.push({ suggestionId: sg.id, reason: 'alreadyDecided' });
        continue;
      }
      seen.add(sg.id);
      if (d.decision === 'reject') {
        sg.status = 'rejected';
        applied.push(sg);
        continue;
      }
      const typed = next[sg.questionId];
      if (typed !== undefined && !sameValue(typed, sg.proposedValue)) {
        skipped.push({ suggestionId: sg.id, reason: 'wouldOverwrite' });
        seen.delete(sg.id);
        continue;
      }
      const q = this.def.questions.find((x) => x.id === sg.questionId);
      if (!q || !validateAnswer(q, sg.proposedValue).ok) {
        skipped.push({ suggestionId: sg.id, reason: 'invalid' });
        continue;
      }
      next[sg.questionId] = sg.proposedValue;
      accepting.push(sg);
    }
    // A question that is hidden once the other accepted answers are applied is not filled.
    for (const sg of accepting) {
      if (!isQuestionVisible(this.def, next, sg.questionId)) {
        skipped.push({ suggestionId: sg.id, reason: 'notVisible' });
        delete next[sg.questionId];
        continue;
      }
      sg.status = 'accepted';
      s.provenance = { ...s.provenance, [sg.questionId]: AI_PROVENANCE_LABEL };
      applied.push(sg);
    }
    const accepted = applied.filter((a) => a.status === 'accepted');
    for (const a of accepted) s.answers[a.questionId] = a.proposedValue;
    if (accepted.length > 0) {
      s.version += 1;
      s.updatedAt = new Date().toISOString();
    }
    return { version: s.version, applied, skipped };
  }
}
