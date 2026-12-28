/**
 * An in-test fake of the business analyst API (queues, assignment, workspace, carried-forward, routing,
 * steps, undo, misroute flags), installed as the axios adapter of the app's one client. It honours
 * `expectedVersion` (409 with `currentVersion`, and `currentAnswers` for an answer save), requires a reason
 * where the contract does, and answers the documented error bodies. It serves a small staff definition that
 * a test may change (add a question with a condition) to prove the screens follow the definition.
 * Test support only: nothing in the app imports it.
 */
import type { ApiErrorBody, ErrorCode } from '@intake/shared/api/common';
import { ERROR_STATUS } from '@intake/shared/api/common';
import type { MeResponse } from '@intake/shared/api/me';
import type { SaveAnswersRequest, TransitionAction, TransitionRequest } from '@intake/shared/api/submissions';
import type { TypeSummary } from '@intake/shared/api/types';
import type {
  CarriedItem,
  AiRoutingCheckView,
  KeptCheckView,
  MisrouteFlagView,
  DomainState,
  QueueItem,
  RoutingDomainRow,
  RoutingPreview,
  UndoAvailability,
  WorkItem,
  WorkReason,
  WorkspaceView,
} from '@intake/shared/api/workspace';
import type { AnswerValue, Definition, Question } from '@intake/shared/definitions/types';
import { sameValue, validateAnswer } from '@intake/shared/engine/answers/index';
import { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { api } from '../services/api.ts';

export const BEA = { oid: 'bea-oid', name: 'Bea Lin' };
export const ANA = { oid: 'ana-oid', name: 'Ana Shah' };

const q = (id: string, sectionId: string, label: string, type: Question['type'], extra: Partial<Question> = {}): Question => ({ id, sectionId, label, type, groups: [2], ...extra });

/** A small staff definition: round 1 (paged), rounds 2 and 3 (sectioned), the stages, and one hidden-by-default section. */
export function workspaceDefinition(): Definition {
  const stage = (id: string, label: string, queue: boolean, editable: Definition['workflow']['stages'][number]['editable'] = []) =>
    ({ id, label, kind: 'active', owner: 'ba', whatHappensNext: '', editable, queue }) as Definition['workflow']['stages'][number];
  return {
    typeId: 'innovation',
    version: 1,
    sections: [
      { id: 'basics', title: 'About the idea', order: 1 },
      { id: 'fit', title: 'Fit and value', order: 2 },
      { id: 'risk', title: 'Risk', order: 3 },
      { id: 'aiGov', title: 'AI governance', order: 4 },
      { id: 'cost', title: 'Cost', order: 5 },
    ],
    questions: [
      { ...q('basics.title', 'basics', 'What is a short title for your idea?', 'shortText', { groups: [1], required: true }) },
      { ...q('strat.problem', 'basics', 'What problem or unmet need does this address?', 'longText', { groups: [1], required: true }) },
      { ...q('basics.usesAI', 'basics', 'Do you expect this idea to use artificial intelligence?', 'yesNo', { groups: [1] }) },
      q('fit.value', 'fit', 'What value does it bring?', 'longText', { required: true }),
      q('fit.phi', 'fit', 'Will this involve Protected Health Information (PHI)?', 'yesNoDescribe', { required: true, carryForward: { from: 'basics.usesAI', map: 'toYesNoDescribe' } }),
      q('risk.ai', 'risk', 'Does it rely on AI or automation?', 'yesNo', { required: true }),
      q('aiGov.how', 'aiGov', 'If AI is involved, how will explainability be handled?', 'longText', { visibleWhen: { label: 'AI is involved', isTrue: { answer: 'risk.ai' } }, required: true }),
      q('cost.capex', 'cost', 'What is the estimated development cost?', 'money', { groups: [3] }),
    ],
    views: [
      { id: 'round1', title: 'Your idea', questionIds: ['basics.title', 'strat.problem', 'basics.usesAI'], layout: { kind: 'paged', chunkBy: 'question', outline: 'stepLabel', aiEntry: 'none' } },
      {
        id: 'round2',
        title: 'Round 2: qualify',
        questionIds: ['fit.value', 'fit.phi', 'risk.ai', 'aiGov.how'],
        contextViewIds: ['round1'],
        layout: { kind: 'sectioned', chunkSize: 5, outline: 'side', context: ['earlierAnswers', 'routing'], density: 'compact', aiEntry: 'inline' },
      },
      {
        id: 'round3',
        title: 'Round 3: assess',
        questionIds: ['cost.capex'],
        contextViewIds: ['round1', 'round2'],
        layout: { kind: 'sectioned', chunkSize: 5, outline: 'side', context: ['earlierAnswers'], density: 'compact', aiEntry: 'none' },
      },
    ],
    domains: [],
    routing: { rules: [], derivedFacts: [], examples: [] },
    workflow: {
      initial: 'draft',
      stages: [
        { ...stage('draft', 'Draft', false, [{ viewId: 'round1', roles: ['submitter'] }]), kind: 'draft', owner: 'submitter' },
        stage('triage', 'With a business analyst', true, [{ viewId: 'round2', roles: ['ba', 'admin'] }]),
        stage('moreInfo', 'Waiting for the submitter', true),
        stage('assessment', 'Being assessed', true, [
          { viewId: 'round2', roles: ['ba', 'admin'] },
          { viewId: 'round3', roles: ['ba', 'admin'] },
        ]),
        stage('domainReview', 'In domain review', true),
        { ...stage('disqualified', 'Disqualified', false), kind: 'terminal' },
      ],
      transitions: [],
    },
    rubrics: [],
    aiTasks: [],
  };
}

export interface FakeRecord {
  id: string;
  version: number;
  stage: string;
  reference: string;
  title: string;
  submitterName: string;
  /** When the draft was started, and when it was sent. */
  createdAt?: string;
  sentAt?: string;
  assignee?: { oid: string; name: string };
  /** Round 1 answers (the submitter's) and the analyst's saved answers; the analyst's are private until published. */
  answers: Record<string, AnswerValue>;
  pending: string[];
  carried: CarriedItem[];
  rows: RoutingDomainRow[];
  confirmation: RoutingPreview['confirmation'];
  flags: MisrouteFlagView[];
  undo: UndoAvailability;
  /** Reasons a step is blocked, by transition id (the engine's words). */
  blocked: Record<string, string[]>;
  ageDays: number;
  attention: string;
  canChangeRouting: boolean;
  /** May add a domain even when routing cannot be changed (the add-only stage). Default: as `canChangeRouting`. */
  canAddRouting?: boolean;
  /** The server's answer when the requester's answers settled the routing and nobody has to confirm it (`confirmationNeeded: false`). */
  noConfirmationNeeded?: boolean;
  /** A domain that the server routes as well once another one is added (Project Management at two or more), as the real rule does. */
  joinOnAdd?: string;
  /** What Undo would restore. */
  undoTo?: string;
  /** The checks the requester kept that are still open (the workspace view carries them when there is any). */
  keptChecks?: KeptCheckView[];
  /** The newest AI routing check (the workspace view carries it when the AI ran). */
  aiRoutingCheck?: AiRoutingCheckView;
  /** Further steps the server lists for this request in any stage (for example the governance steps, which the screen links to). */
  extraActions?: TransitionAction[];
  /** What the work list says about this request. Default: from the stage (triage needs the coordinator, the rest wait). */
  work?: { why: WorkReason; group?: 'needsYou' | 'waiting'; domains?: DomainState[] };
}

export interface FakeCall {
  method: string;
  path: string;
  body?: unknown;
  params?: Record<string, unknown>;
}

const sectionedRows = (): RoutingDomainRow[] =>
  [
    {
      domain: 'security',
      label: 'Security',
      mode: 'computed',
      pass: 1,
      computed: 'routed',
      computedReason: 'Routed to Security: this is not an existing service scope.',
      routed: true,
      reason: 'Routed to Security: this is not an existing service scope.',
      missingFacts: [],
      factLabels: [],
    },
    {
      domain: 'data',
      label: 'Data',
      mode: 'computed',
      pass: 1,
      computed: 'notRouted',
      computedReason: 'Not routed to Data: no new access to non-public data.',
      routed: false,
      reason: 'Not routed to Data: no new access to non-public data.',
      missingFacts: [],
      factLabels: [],
    },
    {
      domain: 'innovation',
      label: 'Innovation',
      mode: 'manual',
      pass: 1,
      computed: 'undetermined',
      computedReason: '',
      routed: null,
      reason: '',
      missingFacts: [],
      factLabels: ['New product invention', 'Has health system value'],
      notice: 'Rule not yet confirmed. The app does not decide this domain; you do.',
    },
    {
      domain: 'projectManagement',
      label: 'Project Management',
      mode: 'computed',
      pass: 2,
      computed: 'routed',
      computedReason: 'Routed to Project Management: 1 other domain routed so far; estimated hours: 90 (rule: more than 80).',
      routed: true,
      reason: 'Routed to Project Management: 1 other domain routed so far; estimated hours: 90 (rule: more than 80).',
      missingFacts: [],
      factLabels: [],
    },
  ] as unknown as RoutingDomainRow[];

export class FakeWorkspaceApi {
  records = new Map<string, FakeRecord>();
  queue: QueueItem[] = [];
  /** The stage the queue holds each item in comes from the item itself. */
  calls: FakeCall[] = [];
  definition: Definition = workspaceDefinition();
  /** Published versions of the type, newest first (for the admin "Move to another version" dialog). */
  publishedVersions = [3, 2, 1];
  /** When set, the next move is refused with this status and message (422 gets `blockedBy`). */
  upgradeRefusal: { status: 422 | 409; message: string; blockedBy?: string[] } | null = null;
  retiredOnUpgrade: string[] = [];
  me: MeResponse = {
    oid: BEA.oid,
    email: 'bea@example.org',
    name: BEA.name,
    roles: ['ba'],
    domains: [],
    capabilities: { scoringAvailable: false, attachmentsAvailable: false, phiWarning: true },
  };
  types: TypeSummary[] = [{ id: 'innovation', label: 'Innovation', description: '', referencePrefix: 'INN', order: 1, publishedVersion: 1, startable: true, aiDraft: true }];
  /** The next assign call fails with this status (once). */
  failAssign: 'server' | 'conflict' | null = null;
  /** Reads of the list fail (counts down). */
  failQueue = 0;
  /** `missing`: the server has no work list (404 on the route), so the page shows the old stage list. */
  workList: 'ok' | 'missing' = 'ok';
  /** Reads of the work list fail (counts down). */
  failWork = 0;
  /** While set, a read of one request (the submission, its workspace view) waits for it: a page can be looked at while it loads. */
  hold: Promise<void> | null = null;
  /** Writes wait for this before the server looks at them (a slow send). */
  holdWrite: Promise<void> | null = null;
  /** Queue reads (`GET /queues/...`) wait for this while it is set: a slow answer. */
  holdQueue: Promise<void> | null = null;
  /** Reads of one request's workspace view fail (counts down). */
  failView = 0;
  /** The most the work list returns; a type with more says `truncated`. The real server says 200. */
  workCap = 200;
  /** The submitter answered nothing wrong: `forbidden` makes every staff route 403. */
  forbidden = false;
  /** Every answer save fails with a server error (the answer stays unsaved on the page). */
  failAnswerSave = false;
  /** A commit saves but publishes nothing (what the server does when the answer is unchanged). */
  refusePublish = false;
  /** Include `version` on queue items, as the contract needs for an assignment without an extra read. */
  nextId = 1;
  private previous: typeof api.defaults.adapter;

  install(): void {
    this.previous = api.defaults.adapter;
    api.defaults.adapter = (config) => this.handle(config);
  }
  uninstall(): void {
    if (this.previous !== undefined) api.defaults.adapter = this.previous;
  }

  /** A request in the stage, with a queue row to match. */
  add(partial: Partial<FakeRecord> & { id: string }): FakeRecord {
    const r: FakeRecord = {
      version: 3,
      stage: 'triage',
      reference: `INN-2026-${String(this.nextId++).padStart(4, '0')}`,
      title: 'Bedside discharge checklist',
      submitterName: 'Sam Ortiz',
      answers: { 'basics.title': 'Bedside discharge checklist', 'strat.problem': 'Nurses re-enter the same steps in three systems.', 'basics.usesAI': true },
      pending: [],
      carried: [],
      rows: sectionedRows(),
      confirmation: { state: 'notConfirmed', reasons: ['Routing has not been confirmed yet. Confirm routing before sending the request to domain review.'] },
      flags: [],
      undo: { available: false, reasons: [] },
      blocked: {},
      ageDays: 3,
      attention: 'Unassigned',
      canChangeRouting: true,
      ...partial,
    };
    this.records.set(r.id, r);
    this.queue.push(this.queueItem(r));
    return r;
  }

  /** The sample routing rows (one of them undecided), for a test that needs them all decided. */
  sampleRows(): RoutingDomainRow[] {
    return sectionedRows();
  }

  /** A carried-forward proposal for a question of round 2. */
  carriedItem(targetId: string, suggested: AnswerValue, extra: Partial<CarriedItem> = {}): CarriedItem {
    const target = this.definition.questions.find((x) => x.id === targetId);
    return {
      targetId,
      targetLabel: target?.label ?? targetId,
      viewId: 'round2',
      sourceId: 'basics.usesAI',
      sourceLabel: 'Do you expect this idea to use artificial intelligence?',
      sourceValue: true,
      status: 'suggested',
      suggested,
      note: 'Carried from the submitter. Confirm it or change it.',
      ...extra,
    };
  }

  /** Someone else changes the request: the version moves on. */
  externalEdit(id: string, answers: Record<string, AnswerValue> = {}): void {
    const r = this.must(id);
    Object.assign(r.answers, answers);
    r.version += 1;
  }
  /** Someone else routes a domain: it can no longer be chosen in an add. The version moves on. */
  externalRoute(id: string, domain: string): void {
    const r = this.must(id);
    const row = r.rows.find((x) => x.domain === domain);
    if (row) row.routed = true;
    r.version += 1;
  }
  patches(): FakeCall[] {
    return this.calls.filter((c) => c.method === 'PATCH');
  }
  writes(): FakeCall[] {
    return this.calls.filter((c) => c.method !== 'GET');
  }
  queueReads(): FakeCall[] {
    return this.calls.filter((c) => c.method === 'GET' && c.path.startsWith('/queues/'));
  }
  workReads(): FakeCall[] {
    return this.calls.filter((c) => c.method === 'GET' && /^\/queues\/[^/]+\/work$/.test(c.path));
  }
  pageReads(): FakeCall[] {
    return this.queueReads().filter((c) => c.params?.['limit'] !== 1 && !c.path.endsWith('/work'));
  }

  private must(id: string): FakeRecord {
    const r = this.records.get(id);
    if (!r) throw new Error(`fake: no request ${id}`);
    return r;
  }

  private stageLabel(id: string): string {
    return this.definition.workflow.stages.find((s) => s.id === id)?.label ?? id;
  }

  private queueItem(r: FakeRecord): QueueItem & { version: number } {
    return {
      id: r.id,
      typeId: 'innovation',
      reference: r.reference,
      title: r.title,
      submitterName: r.submitterName,
      stage: { id: r.stage, label: this.stageLabel(r.stage) },
      ...(r.assignee ? { assignee: r.assignee } : {}),
      assignedToMe: r.assignee?.oid === this.me.oid,
      stageEnteredAt: '2026-01-05T09:00:00.000Z',
      ageDays: r.ageDays,
      updatedAt: '2026-01-05T09:00:00.000Z',
      attentionReason: r.assignee ? (r.assignee.oid === this.me.oid ? 'Waiting for you' : `Assigned to ${r.assignee.name}`) : r.attention,
      routedDomains: [],
      version: r.version,
    };
  }

  /** The work list the way the server builds it: open requests of a type, oldest wait first. */
  private workItems(mine: boolean): WorkItem[] {
    const day = 864e5;
    const queued = new Set(this.definition.workflow.stages.filter((s) => s.queue).map((s) => s.id));
    return [...this.records.values()]
      .filter((r) => queued.has(r.stage) && (!mine || r.assignee?.oid === this.me.oid))
      .map((r): WorkItem => {
        const base =
          r.work ??
          (r.stage === 'triage'
            ? { why: { kind: 'chooseReviewers', answered: false } as WorkReason }
            : r.stage === 'moreInfo'
              ? { why: { kind: 'waitingRequester' } as WorkReason, group: 'waiting' as const }
              : r.stage === 'assessment'
                ? { why: { kind: 'assessment' } as WorkReason }
                : { why: { kind: 'waitingDomains' } as WorkReason, group: 'waiting' as const });
        const group = base.group ?? (base.why.kind.startsWith('waiting') ? 'waiting' : 'needsYou');
        return { ...this.queueItem(r), group, why: base.why, since: new Date(Date.now() - r.ageDays * day).toISOString(), ...(base.domains ? { domains: base.domains } : {}) };
      })
      .sort((a, b) => Date.parse(a.since) - Date.parse(b.since) || (a.id < b.id ? -1 : 1));
  }

  private fail(config: InternalAxiosRequestConfig, code: ErrorCode, message: string, extra: Partial<ApiErrorBody['error']> = {}): never {
    const status = ERROR_STATUS[code];
    const body: ApiErrorBody = { error: { code, message, ...extra } };
    throw new AxiosError(message, String(status), config, {}, { data: body, status, statusText: '', headers: {}, config });
  }
  private ok<T>(config: InternalAxiosRequestConfig, data: T, status = 200) {
    // A copy, as a real response is: a test must not be able to change the fake's state through what the page holds.
    return { data: structuredClone(data), status, statusText: 'OK', headers: {}, config, request: {} };
  }
  private stale(config: InternalAxiosRequestConfig, r: FakeRecord, sent?: number): void {
    if (sent !== r.version) this.fail(config, 'CONFLICT', 'Someone else changed this request.', { currentVersion: r.version, entity: 'submission' });
  }

  private routing(r: FakeRecord): RoutingPreview {
    const pending = r.rows.filter((x) => x.routed === null).map((x) => ({ domain: x.domain, label: x.label }));
    return {
      version: r.version,
      stage: r.stage,
      rows: r.rows,
      routedDomains: r.rows.filter((x) => x.routed === true).map((x) => x.domain),
      pending,
      determined: pending.length === 0,
      facts: { 'routing.otherDomainsRouted': 1 },
      confirmation: r.confirmation,
      carriedFacts: [],
      canChange: r.canChangeRouting,
      canAdd: r.canAddRouting ?? r.canChangeRouting,
      ...(r.noConfirmationNeeded ? { confirmationNeeded: false as const } : {}),
      ...(r.canChangeRouting
        ? {}
        : {
            changeBlockedReason: r.canAddRouting
              ? 'While the IT domains review it you can add an IT domain, but not take one off. A reviewer who thinks a domain does not belong flags it, and you decide.'
              : 'Routing can be changed only while the request is in assessment.',
          }),
    };
  }

  private workspace(r: FakeRecord): WorkspaceView {
    return {
      submissionId: r.id,
      version: r.version,
      stage: { id: r.stage, label: this.stageLabel(r.stage) },
      ...(r.assignee ? { assignee: r.assignee } : {}),
      assignedToMe: r.assignee?.oid === this.me.oid,
      carried: r.carried,
      pendingPublish: r.pending,
      routing: this.routing(r),
      misrouteFlags: r.flags,
      undo: r.undo,
      ...(r.keptChecks && r.keptChecks.length > 0 ? { keptChecks: r.keptChecks } : {}),
      ...(r.aiRoutingCheck ? { aiRoutingCheck: r.aiRoutingCheck } : {}),
    };
  }

  /** Like the real server: every step the person's role may take is listed; one that cannot apply in this stage says `WRONG_STAGE`. */
  private actions(r: FakeRecord): TransitionAction[] {
    const inStage = (stages: string[]): boolean => stages.includes(r.stage);
    const step = (transitionId: string, label: string, reason: TransitionAction['reason'], stages: string[], extra: Partial<TransitionAction> = {}): TransitionAction => {
      if (!inStage(stages))
        return {
          transitionId,
          label,
          allowed: false,
          code: 'WRONG_STAGE',
          reasons: ['This step is not available in the current stage.'],
          reason,
          ...(extra.confirm ? { confirm: extra.confirm } : {}),
        };
      const reasons = r.blocked[transitionId] ?? [];
      return { transitionId, label, allowed: reasons.length === 0, reasons, reason, ...(reasons.length > 0 ? { code: 'REQUIREMENT_UNMET' as const } : {}), ...extra };
    };
    const extra = r.extraActions ?? [];
    if (!['triage', 'assessment'].includes(r.stage)) return extra;
    const unconfirmed = r.confirmation.state === 'confirmed' ? [] : r.confirmation.reasons;
    const send = step('sendToDomains', 'Send to domain review', 'none', ['assessment']);
    const sendBlocked = [...(send.code === 'WRONG_STAGE' ? [] : unconfirmed), ...(r.blocked['sendToDomains'] ?? [])];
    return [
      step('requestInfo', 'Request more information', 'required', ['triage', 'assessment']),
      step('startAssessment', 'Start assessment', 'none', ['triage']),
      step('backToTriage', 'Back to triage', 'optional', ['assessment']),
      step('disqualify', 'Disqualify', 'required', ['triage', 'assessment'], { confirm: 'This closes the request and tells the submitter why.' }),
      send.code === 'WRONG_STAGE' ? send : { ...send, allowed: sendBlocked.length === 0, reasons: sendBlocked },
      ...extra,
    ];
  }

  private staffResponse(r: FakeRecord) {
    const editable = this.definition.workflow.stages.find((s) => s.id === r.stage)?.editable.map((e) => e.viewId) ?? [];
    return {
      audience: 'staff',
      version: r.version,
      definitionVersion: 1,
      editableViewIds: editable,
      actions: this.actions(r),
      ...(r.sentAt ? { sentAt: r.sentAt } : {}),
      submission: {
        id: r.id,
        ...(r.createdAt ? { createdAt: r.createdAt } : {}),
        typeId: 'innovation',
        definitionVersion: 1,
        reference: r.reference,
        stage: r.stage,
        title: r.title,
        version: r.version,
        submitter: { oid: 'sam-oid', name: r.submitterName, email: 'sam@example.org' },
        ...(r.assignee ? { assignee: r.assignee } : {}),
        answers: r.answers,
        visibleAnswers: {},
        answerMeta: {},
        followUps: [],
        misrouteFlags: r.flags,
        domainReviews: [],
        extra: {},
      },
    };
  }

  private page<T>(all: T[], config: InternalAxiosRequestConfig): { items: T[]; cursor?: string; total: number } {
    const p = (config.params ?? {}) as { limit?: number; cursor?: string };
    const limit = p.limit ?? 50;
    const start = p.cursor ? Number(p.cursor) : 0;
    const items = all.slice(start, start + limit);
    const next = start + limit < all.length ? String(start + limit) : undefined;
    return { items, ...(next ? { cursor: next } : {}), total: all.length };
  }

  private async handle(config: InternalAxiosRequestConfig) {
    const method = (config.method ?? 'get').toUpperCase();
    const path = (config.url ?? '').replace(/^\/api/, '').split('?')[0] ?? '';
    const body: unknown = typeof config.data === 'string' && config.data ? JSON.parse(config.data) : config.data;
    if (this.hold && method === 'GET' && /^\/submissions\/[^/]+(\/workspace)?$/.test(path)) await this.hold;
    if (this.holdQueue && method === 'GET' && path.startsWith('/queues/')) await this.holdQueue;
    this.calls.push({ method, path, body, ...(config.params ? { params: config.params as Record<string, unknown> } : {}) });
    if (this.holdWrite && method !== 'GET') await this.holdWrite;

    if (method === 'GET' && path === '/me') return this.ok(config, this.me);
    if (method === 'GET' && path === '/types') return this.ok(config, { items: this.types });
    if (method === 'GET' && /^\/types\/[^/]+\/definitions\/\d+$/.test(path)) return this.ok(config, { typeId: 'innovation', version: 1, audience: 'staff', definition: this.definition });
    if (method === 'GET' && /^\/admin\/types\/[^/]+\/versions$/.test(path)) {
      return this.ok(config, {
        typeId: 'innovation',
        items: this.publishedVersions.map((v, i) => ({ version: v, publishedBy: 'Ada Park', publishedAt: '2026-01-01T00:00:00.000Z', notes: '', isLatest: i === 0 })),
      });
    }
    const up = /^\/admin\/submissions\/([^/]+)\/definition-upgrade$/.exec(path);
    if (method === 'POST' && up) {
      const req = body as { toVersion: number };
      const r = this.records.get(decodeURIComponent(up[1] ?? ''));
      if (!r) this.fail(config, 'NOT_FOUND', 'That request was not found.');
      if (this.upgradeRefusal) {
        const f = this.upgradeRefusal;
        this.fail(config, f.status === 422 ? 'UNPROCESSABLE' : 'REQUIREMENT_UNMET', f.message, f.blockedBy ? { blockedBy: f.blockedBy } : {});
      }
      r.version += 1;
      return this.ok(config, { version: r.version, fromVersion: 1, toVersion: req.toVersion, updatedAt: '2026-01-02T00:00:00.000Z', retiredQuestionIds: this.retiredOnUpgrade });
    }
    if (this.forbidden) this.fail(config, 'FORBIDDEN', 'This is for the intake team.');

    const wm = /^\/queues\/([^/]+)\/work$/.exec(path);
    if (method === 'GET' && wm) {
      if (this.workList === 'missing') this.fail(config, 'NOT_FOUND', 'No such route.');
      if (this.failWork > 0) {
        this.failWork -= 1;
        this.fail(config, 'INTERNAL', 'The list could not be read.');
      }
      const mine = (config.params as { assignedToMe?: boolean } | undefined)?.assignedToMe === true;
      const all = this.workItems(mine);
      return this.ok(config, { typeId: 'innovation', items: all.slice(0, this.workCap), total: all.length, ...(all.length > this.workCap ? { truncated: true as const } : {}) });
    }

    const qm = /^\/queues\/([^/]+)\/stages\/([^/]+)$/.exec(path);
    if (method === 'GET' && qm) {
      if (this.failQueue > 0 && (config.params as { limit?: number } | undefined)?.limit !== 1) {
        this.failQueue -= 1;
        this.fail(config, 'INTERNAL', 'The list could not be read.');
      }
      const stage = decodeURIComponent(qm[2] ?? '');
      const mine = (config.params as { assignedToMe?: boolean } | undefined)?.assignedToMe === true;
      const label = this.stageLabel(stage);
      const items = this.queue.filter((i) => i.stage.id === stage && (!mine || i.assignedToMe));
      return this.ok(config, { typeId: 'innovation', stage: { id: stage, label }, ...this.page(items, config) });
    }

    const m =
      /^\/submissions\/([^/]+)(?:\/(assignee|workspace|answers|transitions|carried\/confirm|routing\/confirm|routing\/add|routing|undo|routing\/[^/]+|kept-checks\/[^/]+\/dismiss|misroute-flags\/[^/]+))?$/.exec(
        path,
      );
    if (!m) this.fail(config, 'NOT_FOUND', `fake: no route ${method} ${path}`);
    const r = this.records.get(decodeURIComponent(m[1] ?? ''));
    if (!r) this.fail(config, 'NOT_FOUND', 'That request was not found.');
    const sub = m[2];

    if (method === 'GET' && sub === undefined) return this.ok(config, this.staffResponse(r));
    if (method === 'GET' && sub === 'workspace') {
      if (this.failView > 0) {
        this.failView -= 1;
        this.fail(config, 'INTERNAL', 'The request could not be read.');
      }
      return this.ok(config, this.workspace(r));
    }
    if (method === 'GET' && sub === 'routing') return this.ok(config, this.routing(r));

    if (method === 'PUT' && sub === 'assignee') {
      const req = body as { oid: string | null; name?: string; expectedVersion: number };
      if (this.failAssign === 'server') {
        this.failAssign = null;
        this.fail(config, 'INTERNAL', 'Something went wrong on our side.');
      }
      if (this.failAssign === 'conflict') {
        this.failAssign = null;
        this.fail(config, 'CONFLICT', 'Someone else changed this request.', { currentVersion: r.version + 1 });
      }
      this.stale(config, r, req.expectedVersion);
      const same = r.assignee?.oid === req.oid;
      if (!same) {
        if (req.oid === null) delete r.assignee;
        else r.assignee = { oid: req.oid, name: req.oid === this.me.oid ? this.me.name : (req.name ?? '') };
        r.version += 1;
        const at = this.queue.findIndex((i) => i.id === r.id);
        if (at >= 0) this.queue[at] = this.queueItem(r);
      }
      return this.ok(config, { version: r.version, updatedAt: new Date().toISOString(), assignee: r.assignee ?? null });
    }

    if (method === 'PATCH' && sub === 'answers') {
      if (this.failAnswerSave) this.fail(config, 'INTERNAL', 'The answer could not be saved.');
      const req = body as SaveAnswersRequest;
      const view = this.definition.views.find((v) => v.id === req.viewId);
      const fieldErrors: Record<string, string[]> = {};
      for (const [id, value] of Object.entries(req.answers)) {
        const question = this.definition.questions.find((x) => x.id === id);
        if (!question || !view?.questionIds.includes(id)) fieldErrors[id] = ['This question is not part of this form.'];
        else if (value !== null) {
          const res = validateAnswer(question, value);
          if (!res.ok) fieldErrors[id] = [res.message];
        }
      }
      if (Object.keys(fieldErrors).length > 0) this.fail(config, 'VALIDATION', 'Some answers need fixing.', { fieldErrors });
      if (req.expectedVersion !== r.version) {
        const currentAnswers: Record<string, AnswerValue | null> = {};
        for (const [id, value] of Object.entries(req.answers)) {
          const cur = r.answers[id];
          if (!sameValue(cur, value ?? undefined)) currentAnswers[id] = cur ?? null;
        }
        this.fail(config, 'CONFLICT', 'Someone else changed this request.', { currentVersion: r.version, currentAnswers, entity: 'submission' });
      }
      const saved: string[] = [];
      for (const [id, value] of Object.entries(req.answers)) {
        const cur = r.answers[id];
        if (value === null) {
          if (cur !== undefined) {
            delete r.answers[id];
            saved.push(id);
          }
        } else if (!sameValue(cur, value)) {
          r.answers[id] = value;
          saved.push(id);
        }
        if (saved.includes(id) && req.commit !== true && !r.pending.includes(id)) r.pending.push(id);
      }
      // The contract: a commit publishes what was typed (and anything of this view still private).
      if (req.commit === true && !this.refusePublish) r.pending = r.pending.filter((p) => !(view?.questionIds.includes(p) ?? false));
      if (saved.length > 0 || req.commit === true) r.version += 1;
      return this.ok(config, { version: r.version, updatedAt: new Date().toISOString(), savedQuestionIds: saved, title: r.title, actions: this.actions(r) });
    }

    if (method === 'POST' && sub === 'carried/confirm') {
      const req = body as { viewId: string; questionIds: string[]; expectedVersion: number };
      this.stale(config, r, req.expectedVersion);
      const bad = req.questionIds.filter((id) => !r.carried.some((c) => c.targetId === id && c.viewId === req.viewId));
      if (bad.length > 0) this.fail(config, 'VALIDATION', 'Nothing to confirm.', { fieldErrors: Object.fromEntries(bad.map((b) => [b, ['There is nothing to confirm for this question.']])) });
      r.carried = r.carried.map((c) => {
        if (!req.questionIds.includes(c.targetId)) return c;
        if (c.suggested !== undefined) r.answers[c.targetId] = c.suggested;
        return { ...c, status: 'confirmed', confirmed: { by: this.me.name, at: new Date().toISOString() } };
      });
      r.version += 1;
      return this.ok(config, { version: r.version, updatedAt: new Date().toISOString(), confirmedQuestionIds: req.questionIds, carried: r.carried });
    }

    if (method === 'POST' && sub === 'routing/add') {
      const req = body as { domains: string[]; reason: string; expectedVersion: number };
      this.stale(config, r, req.expectedVersion);
      if (!req.reason?.trim()) this.fail(config, 'REASON_REQUIRED', 'Say why.', { fieldErrors: { reason: ['A reason is required.'] } });
      for (const id of req.domains) {
        const row = r.rows.find((x) => x.domain === id);
        if (!row) this.fail(config, 'NOT_FOUND', 'No such domain.');
        const decision = { routed: true, reason: req.reason, by: this.me.name, at: new Date().toISOString() };
        if (row.mode === 'manual') row.manualDecision = decision;
        else row.override = decision;
        row.routed = true;
        row.reason = `${row.mode === 'manual' ? 'Decided' : 'Overridden'} by ${this.me.name}: ${req.reason}`;
      }
      const joins = r.joinOnAdd ? r.rows.find((x) => x.domain === r.joinOnAdd && x.routed !== true) : undefined;
      if (joins) {
        joins.routed = true;
        joins.reason = 'Routed to Project Management: 2 other domains routed.';
      }
      if (r.confirmation.state === 'confirmed') r.confirmation = { state: 'stale', reasons: ['Routing changed after it was confirmed. Confirm routing again.'] };
      r.version += 1;
      return this.ok(config, { version: r.version, routing: this.routing(r) });
    }

    const domain = /^routing\/([^/]+)$/.exec(sub ?? '');
    if (domain && domain[1] !== 'confirm' && (method === 'PUT' || method === 'DELETE')) {
      const req = body as { kind: 'override' | 'manual'; routed?: boolean; reason: string; expectedVersion: number };
      this.stale(config, r, req.expectedVersion);
      if (!req.reason?.trim()) this.fail(config, 'REASON_REQUIRED', 'Say why.', { fieldErrors: { reason: ['A reason is required.'] } });
      const row = r.rows.find((x) => x.domain === decodeURIComponent(domain[1] ?? ''));
      if (!row) this.fail(config, 'NOT_FOUND', 'No such domain.');
      const decision = { routed: req.routed ?? false, reason: req.reason, by: this.me.name, at: new Date().toISOString() };
      if (method === 'PUT') {
        if (req.kind === 'manual') row.manualDecision = decision;
        else row.override = decision;
        row.routed = decision.routed;
        row.reason = req.kind === 'manual' ? `Decided by ${this.me.name}: ${req.reason}` : `Overridden by ${this.me.name}: ${req.reason}`;
      } else {
        delete row.override;
        delete row.manualDecision;
        row.routed = row.mode === 'manual' ? null : row.computed === 'routed' ? true : row.computed === 'notRouted' ? false : null;
        row.reason = row.computedReason;
      }
      if (r.confirmation.state === 'confirmed') r.confirmation = { state: 'stale', reasons: [`${row.label} routing changed after it was confirmed. Confirm routing again.`] };
      r.version += 1;
      return this.ok(config, { version: r.version, routing: this.routing(r) });
    }

    if (method === 'POST' && sub === 'routing/confirm') {
      this.stale(config, r, (body as { expectedVersion: number }).expectedVersion);
      const open = r.rows.filter((x) => x.routed === null);
      if (open.length > 0) this.fail(config, 'REQUIREMENT_UNMET', 'Routing is not decided yet.', { blockedBy: open.map((x) => `${x.label}: decision needed`) });
      r.confirmation = { state: 'confirmed', by: this.me.name, at: new Date().toISOString(), reasons: [] };
      r.version += 1;
      return this.ok(config, { version: r.version, routing: this.routing(r) });
    }

    const flag = /^misroute-flags\/([^/]+)$/.exec(sub ?? '');
    if (method === 'PUT' && flag) {
      const req = body as { resolution: 'remove' | 'keep'; reason: string; expectedVersion: number };
      this.stale(config, r, req.expectedVersion);
      if (!req.reason?.trim()) this.fail(config, 'REASON_REQUIRED', 'Say why.');
      const f = r.flags.find((x) => x.id === decodeURIComponent(flag[1] ?? ''));
      if (!f) this.fail(config, 'NOT_FOUND', 'No such flag.');
      if (f.status === 'resolved') this.fail(config, 'CONFLICT', 'That flag is already resolved.', { currentVersion: r.version });
      f.status = 'resolved';
      f.resolution = { kind: req.resolution, reason: req.reason, by: BEA, at: new Date().toISOString() };
      if (req.resolution === 'remove') {
        const row = r.rows.find((x) => x.domain === f.domain);
        if (row) {
          row.routed = false;
          row.reason = `Overridden by ${this.me.name}: ${req.reason}`;
        }
      }
      r.version += 1;
      return this.ok(config, { version: r.version, flag: f, routing: this.routing(r) });
    }

    if (method === 'POST' && sub === 'transitions') {
      const req = body as TransitionRequest;
      this.stale(config, r, req.expectedVersion);
      const action = this.actions(r).find((a) => a.transitionId === req.transitionId);
      if (!action) this.fail(config, 'WRONG_STAGE', 'That step is not available for this request now.');
      if (!action.allowed) this.fail(config, 'REQUIREMENT_UNMET', 'This step is not allowed yet.', { blockedBy: action.reasons });
      if (action.reason === 'required' && !req.reason?.trim()) this.fail(config, 'REASON_REQUIRED', 'A reason is required.', { blockedBy: ['A reason is required.'] });
      const from = r.stage;
      const to =
        ({ requestInfo: 'moreInfo', startAssessment: 'assessment', backToTriage: 'triage', disqualify: 'disqualified', sendToDomains: 'domainReview' } as Record<string, string>)[req.transitionId] ??
        from;
      r.stage = to;
      r.version += 1;
      const undoable = ['requestInfo', 'startAssessment', 'disqualify'].includes(req.transitionId);
      r.undo = undoable ? { available: true, transitionId: req.transitionId, label: action.label, reasons: [] } : { available: false, reasons: [] };
      r.undoTo = from;
      const at = this.queue.findIndex((i) => i.id === r.id);
      if (at >= 0) this.queue[at] = this.queueItem(r);
      return this.ok(config, { transitionId: req.transitionId, fromStage: from, toStage: to, submission: this.staffResponse(r) });
    }

    const kept = /^kept-checks\/([^/]+)\/dismiss$/.exec(sub ?? '');
    if (method === 'POST' && kept) {
      const qid = decodeURIComponent(kept[1] ?? '');
      if (!(r.keptChecks ?? []).some((k) => k.questionId === qid)) this.fail(config, 'NOT_FOUND', 'That kept check was not found.');
      r.keptChecks = (r.keptChecks ?? []).filter((k) => k.questionId !== qid);
      r.version += 1;
      return this.ok(config, { questionId: qid, version: r.version, dismissedAt: '2026-01-06T09:00:00.000Z', keptChecks: r.keptChecks });
    }

    if (method === 'POST' && sub === 'undo') {
      const req = body as { reason: string; expectedVersion: number };
      this.stale(config, r, req.expectedVersion);
      if (!r.undo.available) this.fail(config, 'REQUIREMENT_UNMET', 'This cannot be undone.', { blockedBy: r.undo.reasons });
      if (!req.reason?.trim()) this.fail(config, 'REASON_REQUIRED', 'A reason is required.');
      const from = r.stage;
      r.stage = r.undoTo ?? 'triage';
      r.undo = { available: false, reasons: ['Undo is no longer available: that step was already undone.'] };
      r.version += 1;
      return this.ok(config, { undoneTransitionId: 'x', fromStage: from, toStage: r.stage, version: r.version, submission: this.staffResponse(r) });
    }
    return this.fail(config, 'NOT_FOUND', `fake: no route ${method} ${path}`);
  }
}
