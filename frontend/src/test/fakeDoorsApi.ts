/**
 * An in-test fake of the IT domain work API (`shared/src/api/doors.ts`), layered over whichever fake is already
 * installed (the workspace or the submitter fake): door routes are answered here, every other route goes on to
 * the fake underneath. It honours per-question revisions (409 `CONFLICT` with `currentAnswers`) and the
 * requirement `version` (409 otherwise), requires a reason to waive, and numbers issued versions.
 * Test support only: nothing in the app imports it.
 */
import type { ApiErrorBody, ErrorCode } from '@intake/shared/api/common';
import { ERROR_STATUS } from '@intake/shared/api/common';
import type { DocumentSnapshotView, DoorActionState, DoorRequirementView, DoorsOverview, SnapshotSummary } from '@intake/shared/api/doors';
import type { AiSuggestionResponse } from '@intake/shared/api/ai';
import type { DoorRequirement } from '@intake/shared/definitions/doors';
import type { AnswerValue, Definition, Question } from '@intake/shared/definitions/types';
import type { DocumentModel } from '@intake/shared/engine/doors/index';
import { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { api } from '../services/api.ts';

export interface DoorCall {
  method: string;
  path: string;
  body?: unknown;
}

const allowed: DoorActionState = { allowed: true, reasons: [] };

/** A requirement view with sensible defaults; a test overrides what it is about. */
export function requirementView(partial: Partial<DoorRequirementView> & Pick<DoorRequirementView, 'requirementId' | 'kind' | 'label'>): DoorRequirementView {
  return {
    domain: 'data',
    purpose: 'Why this IT domain needs it.',
    state: 'notStarted',
    reason: '',
    applicable: true,
    complete: false,
    satisfied: false,
    version: 0,
    actions: {},
    ...partial,
  };
}

export const doorQuestion = (id: string, label: string, type: Question['type'] = 'longText', extra: Partial<Question> = {}): Question => ({
  id,
  sectionId: 'door.data',
  label,
  type,
  groups: [1],
  scope: 'door',
  ...extra,
});

/** Adds a door section, two door questions and one view of them (sectioned, or paged one question per page) to a definition. */
export function withDoorView(def: Definition, layout: 'sectioned' | 'paged'): Definition {
  def.sections.push({ id: 'door.data', title: 'Data needs', order: 9 });
  def.questions.push(doorQuestion('dq.a', 'Which tables are needed?'), doorQuestion('dq.b', 'How long is access needed?', 'shortText'));
  def.views.push({
    id: 'doorv',
    title: 'Data questions',
    questionIds: ['dq.a', 'dq.b'],
    contextQuestionIds: ['strat.problem'],
    layout:
      layout === 'paged'
        ? {
            kind: 'paged',
            chunkBy: 'question',
            outline: 'stepLabel',
            aiEntry: 'none',
          }
        : {
            kind: 'sectioned',
            chunkSize: 5,
            outline: 'side',
            context: [],
            density: 'compact',
            aiEntry: 'none',
          },
  });
  return def;
}

export const QUESTIONS_REQUIREMENT: DoorRequirement = {
  id: 'data.intake',
  domain: 'data',
  label: 'Data intake questions',
  purpose: 'Tells the Data team what you need.',
  status: 'active',
  settings: {
    responsible: ['ba'],
    openIn: ['triage'],
    blocks: { signOff: true, transitionIds: [] },
    appliesWhen: 'always',
    submitterSees: 'status',
  },
  contact: null,
  source: 'test',
  kind: 'questions',
  viewId: 'doorv',
};

/** An issued version without its content. */
export const summaryOf = (s: DocumentSnapshotView): SnapshotSummary => ({
  requirementId: s.requirementId,
  seq: s.seq,
  issuedBy: s.issuedBy,
  issuedAt: s.issuedAt,
  definitionVersion: s.definitionVersion,
  sourceHash: s.sourceHash,
  missingSectionIds: s.missingSectionIds,
});

/** A `doorDraft@2` brief point as the suggestions route returns it (no question; `kind: 'brief'`). `quoteQuestionId` is absent on drafts made before it was stored. */
export const briefSuggestion = (id: string, requirementId: string, text: string, quote: string, quoteLabel?: string, quoteQuestionId?: string): AiSuggestionResponse =>
  ({
    id,
    jobId: 'job1',
    task: 'doorDraft',
    questionId: '',
    requirementId,
    proposedValue: '',
    quote,
    status: 'pending',
    kind: 'brief',
    text,
    ...(quoteLabel !== undefined ? { quoteLabel } : {}),
    ...(quoteQuestionId !== undefined ? { quoteQuestionId } : {}),
  }) as unknown as AiSuggestionResponse;

/** A `doorDraft@2` comparison with a past request (`kind: 'comparison'`). `quoteHereQuestionId` names the answer of THIS request that `quoteHere` was found in. */
export const comparisonSuggestion = (
  id: string,
  requirementId: string,
  c: { requestId: string; point: string; quoteHere?: string; quoteThere: string; quoteHereLabel?: string; quoteThereLabel?: string; quoteHereQuestionId?: string },
): AiSuggestionResponse =>
  ({ id, jobId: 'job1', task: 'doorDraft', questionId: '', requirementId, proposedValue: '', quote: '', status: 'pending', kind: 'comparison', ...c }) as unknown as AiSuggestionResponse;

/** A drafted answer to one door question. `quoteQuestionId` is the answer the quote was found in (absent on older drafts). */
export const answerSuggestion = (id: string, requirementId: string, questionId: string, proposedValue: AnswerValue, quote: string, quoteQuestionId?: string): AiSuggestionResponse =>
  ({
    id,
    jobId: 'job1',
    task: 'doorDraft',
    questionId,
    requirementId,
    proposedValue,
    quote,
    status: 'pending',
    ...(quoteQuestionId !== undefined ? { quoteQuestionId } : {}),
  }) as unknown as AiSuggestionResponse;

export class FakeDoorsApi {
  overview: DoorsOverview;
  calls: DoorCall[] = [];
  snapshots: DocumentSnapshotView[] = [];
  suggestions: AiSuggestionResponse[] = [];
  /** The next answers save finds this question changed by someone else (once). */
  conflictOn: { questionId: string; theirs: AnswerValue } | null = null;
  /** Builds the model an issue stores (a test passes `buildDocumentModel` over its own answers). */
  issueModel: () => DocumentModel = () => ({
    title: 'Document',
    sections: [],
    missingSectionIds: [],
  });
  /** Served instead of the submitter's definition (the submitter fake serves its own). */
  submitterDefinition: unknown = null;
  private previous: typeof api.defaults.adapter;

  constructor(requirements: DoorRequirementView[] = [], audience: DoorsOverview['audience'] = 'staff') {
    this.overview = {
      submissionId: 'r1',
      audience,
      requirements,
      answers: {},
      answerRevs: {},
      answersVersion: 1,
    };
  }

  install(): void {
    this.previous = api.defaults.adapter;
    api.defaults.adapter = (config) => this.handle(config);
  }
  uninstall(): void {
    if (this.previous !== undefined) api.defaults.adapter = this.previous;
  }
  writes(): DoorCall[] {
    return this.calls.filter((c) => c.method !== 'GET');
  }

  private fail(config: InternalAxiosRequestConfig, code: ErrorCode, message: string, extra: Partial<ApiErrorBody['error']> = {}): never {
    const status = ERROR_STATUS[code];
    throw new AxiosError(
      message,
      String(status),
      config,
      {},
      {
        data: { error: { code, message, ...extra } } satisfies ApiErrorBody,
        status,
        statusText: '',
        headers: {},
        config,
      },
    );
  }
  private ok<T>(config: InternalAxiosRequestConfig, data: T, status = 200) {
    // A copy, as a real response is: a test must not be able to change the fake's state through what the page holds.
    return { data: structuredClone(data), status, statusText: 'OK', headers: {}, config, request: {} };
  }
  private view(rid: string): DoorRequirementView {
    const r = this.overview.requirements.find((x) => x.requirementId === rid);
    if (!r) throw new Error(`fake: no requirement ${rid}`);
    return r;
  }

  private async handle(config: InternalAxiosRequestConfig) {
    const method = (config.method ?? 'get').toUpperCase();
    const path = (config.url ?? '').replace(/^\/api/, '').split('?')[0] ?? '';
    const body: unknown = typeof config.data === 'string' && config.data ? JSON.parse(config.data) : config.data;
    const mine = /\/doors(\/|$)|\/ai-jobs\/job1$|\/ai-suggestions$/.test(path) || (this.submitterDefinition !== null && /^\/types\/[^/]+\/definitions\/\d+$/.test(path));
    if (!mine) return typeof this.previous === 'function' ? this.previous(config) : this.fail(config, 'NOT_FOUND', `fake: no route ${method} ${path}`);
    this.calls.push({ method, path, body });

    if (method === 'GET' && /^\/types\//.test(path))
      return this.ok(config, {
        typeId: 'innovation',
        version: 1,
        audience: 'submitter',
        definition: this.submitterDefinition,
      });
    if (method === 'GET' && path.endsWith('/ai-jobs/job1'))
      return this.ok(config, {
        id: 'job1',
        task: 'doorDraft',
        status: 'succeeded',
        createdAt: '2026-01-01T00:00:00.000Z',
      });
    if (method === 'GET' && path.endsWith('/ai-suggestions')) return this.ok(config, { items: this.suggestions });
    if (method === 'GET' && /\/doors$/.test(path)) return this.ok(config, this.overview);

    if (method === 'PATCH' && /\/doors\/answers$/.test(path)) {
      const req = body as {
        requirementId: string;
        answers: Record<string, AnswerValue | null>;
        baseRevs: Record<string, number>;
      };
      if (this.conflictOn && req.answers[this.conflictOn.questionId] !== undefined) {
        const c = this.conflictOn;
        this.conflictOn = null;
        this.overview.answers[c.questionId] = c.theirs;
        this.overview.answerRevs[c.questionId] = (this.overview.answerRevs[c.questionId] ?? 0) + 1;
        this.fail(config, 'CONFLICT', 'Someone else changed this answer.', {
          currentAnswers: { [c.questionId]: c.theirs },
          entity: 'doorAnswers',
        });
      }
      for (const [q, v] of Object.entries(req.answers)) {
        if ((this.overview.answerRevs[q] ?? 0) > (req.baseRevs[q] ?? 0))
          this.fail(config, 'CONFLICT', 'Someone else changed this answer.', {
            currentAnswers: { [q]: this.overview.answers[q] ?? null },
          });
        if (v === null) delete this.overview.answers[q];
        else this.overview.answers[q] = v;
        this.overview.answerRevs[q] = (this.overview.answerRevs[q] ?? 0) + 1;
      }
      this.overview.answersVersion += 1;
      return this.ok(config, {
        savedQuestionIds: Object.keys(req.answers),
        answerRevs: this.overview.answerRevs,
        answersVersion: this.overview.answersVersion,
        requirement: this.view(req.requirementId),
      });
    }

    const dec = /\/ai-suggestions\/([^/]+)\/decision$/.exec(path);
    if (method === 'POST' && dec) {
      const sg = this.suggestions.find((x) => x.id === decodeURIComponent(dec[1] ?? ''));
      if (!sg) return this.fail(config, 'NOT_FOUND', 'That suggestion was not found.');
      const d = body as {
        decision: 'accept' | 'edit' | 'reject';
        editedValue?: AnswerValue;
      };
      sg.status = d.decision === 'accept' ? 'accepted' : d.decision === 'edit' ? 'edited' : 'rejected';
      if (d.decision !== 'reject') {
        this.overview.answers[sg.questionId] = d.editedValue ?? sg.proposedValue;
        this.overview.answerRevs[sg.questionId] = (this.overview.answerRevs[sg.questionId] ?? 0) + 1;
      }
      return this.ok(config, {
        answerRevs: this.overview.answerRevs,
        answersVersion: this.overview.answersVersion,
        suggestion: sg,
      });
    }

    const m = /\/doors\/requirements\/([^/]+)\/(external-form|waive|recorded-elsewhere|issue|snapshots|ai-draft)(?:\/(.+))?$/.exec(path);
    if (!m) return this.fail(config, 'NOT_FOUND', `fake: no door route ${method} ${path}`);
    const r = this.view(decodeURIComponent(m[1] ?? ''));
    const what = m[2];
    const req = (body ?? {}) as Record<string, unknown>;

    if (what === 'snapshots') {
      if (m[3] !== undefined) {
        const s = this.snapshots.find((x) => String(x.seq) === m[3]);
        return s ? this.ok(config, { snapshot: s }) : this.fail(config, 'NOT_FOUND', 'No such version.');
      }
      const items: SnapshotSummary[] = [...this.snapshots].reverse().map(summaryOf);
      return this.ok(config, { items });
    }
    if (what === 'ai-draft') return this.ok(config, { jobId: 'job1' }, 202);
    if (req['expectedVersion'] !== undefined && req['expectedVersion'] !== r.version) this.fail(config, 'CONFLICT', 'Someone else changed this requirement.');
    if (what === 'waive') {
      if (method === 'POST') {
        if (typeof req['reason'] !== 'string' || req['reason'] === '') this.fail(config, 'VALIDATION', 'A reason is required.');
        r.waiver = {
          reason: String(req['reason']),
          by: 'Bea Lin',
          at: '2026-01-02T10:00:00.000Z',
        };
        r.state = 'waived';
        r.reason = '';
        r.actions.waive = { allowed: false, reasons: ['Already waived.'] };
        r.actions.unwaive = allowed;
      } else {
        delete r.waiver;
        r.state = 'notStarted';
        r.actions.waive = allowed;
        r.actions.unwaive = { allowed: false, reasons: ['Not waived.'] };
      }
      r.version += 1;
      return this.ok(config, { requirement: r });
    }
    if (what === 'external-form') {
      r.externalForm = {
        statusId: String(req['statusId']),
        ...(req['reference'] ? { reference: String(req['reference']) } : {}),
        ...(req['link'] ? { link: String(req['link']) } : {}),
        by: 'Bea Lin',
        at: '2026-01-02T10:00:00.000Z',
      };
      r.state = 'inProgress';
      r.version += 1;
      return this.ok(config, { requirement: r });
    }
    if (what === 'issue') {
      const seq = this.snapshots.length + 1;
      if (req['expectedSeq'] !== seq - 1) this.fail(config, 'CONFLICT', 'A newer version was issued.');
      const model = this.issueModel();
      const snap: DocumentSnapshotView = {
        requirementId: r.requirementId,
        seq,
        issuedBy: 'Bea Lin',
        issuedAt: '2026-01-02T10:00:00.000Z',
        definitionVersion: 1,
        sourceHash: `h${seq}`,
        missingSectionIds: model.missingSectionIds,
        model,
      };
      this.snapshots.push(snap);
      r.latestSnapshot = summaryOf(snap);
      r.state = 'complete';
      return this.ok(config, { requirement: r, snapshot: snap }, 201);
    }
    return this.fail(config, 'NOT_FOUND', `fake: no door route ${method} ${path}`);
  }
}
