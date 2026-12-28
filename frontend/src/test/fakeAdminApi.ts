/**
 * An in-test fake of the admin API (catalog, draft, typed edits, checks, diff, publish, discard, versions),
 * installed as the axios adapter of the app's one client. It keeps entity revisions like the real server: an
 * edit made from an older revision is refused with 409 CONFLICT only when someone else changed THE SAME entity
 * (`error.entity`, `error.currentVersion`, and a message naming who); edits to other entities all succeed.
 * Publish answers the documented errors (409 stale revision, 409 nothing to publish, 409 unacknowledged
 * warnings, 422 lint errors with `blockedBy` and `fieldErrors`). It applies edits with the shared `applyEdit`
 * and checks with the shared `lintDefinition`, `diffDefinitions` and `explain`, so it agrees with the app.
 * Test support only: nothing in the app imports it.
 */
import type {
  AdminLintResponse,
  AdminTypeSummary,
  CreateTypeRequest,
  DraftView,
  EditRequest,
  ExplainRequest,
  RoutingTrialResponse,
  ImportLibraryRequest,
  PublishRequest,
  VersionSummary,
} from '@intake/shared/api/admin';
import type { ApiErrorBody, ErrorCode } from '@intake/shared/api/common';
import type { DraftStart } from '@intake/shared/ports/models';
import { beganAnew, startOf } from './fakeDraftStart.ts';
import { ERROR_STATUS } from '@intake/shared/api/common';
import type { MeResponse } from '@intake/shared/api/me';
import { applyEdit, describeEntityKey, entityKeyOf, type DefinitionEdit } from '@intake/shared/definitions/edits';
import type { Definition } from '@intake/shared/definitions/types';
import { explain, UNKNOWN } from '@intake/shared/engine/condition/index';
import { getLibraryItem, libraryClosure } from '@intake/shared/definitions/library/index';
import { diffDefinitions } from '@intake/shared/engine/diff/index';
import { lintDefinition } from '@intake/shared/lint/index';
import { minimalDefinition } from '@intake/shared/lint/minimalDefinition';
import type { LintIssue } from '@intake/shared/lint/index';
import { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { api } from '../services/api.ts';

export const ADA = { oid: 'ada-oid', name: 'Ada Park' };
export const BEA_ADMIN = 'Bea Lin';

/** The definition the editor tests work on: lints with no errors, has a paged and a sectioned view, and a computed routing rule. */
export function innovationDefinition(): Definition {
  const base = minimalDefinition();
  return {
    ...base,
    typeId: 'innovation',
    sections: [
      { id: 's1', title: 'Basics', order: 1 },
      { id: 's2', title: 'Risk', order: 2 },
    ],
    questions: [
      ...base.questions.map((q) => (q.id === 'q.flag' || q.id === 'q.fact' || q.id === 'q.detail' ? { ...q, sectionId: 's2' } : q)),
      { id: 'q.size', sectionId: 's2', label: 'How many people will use it?', type: 'number', groups: [2] },
      { id: 'q.notes', sectionId: 's2', label: 'Anything else we should know?', type: 'longText', groups: [2] },
    ],
    views: base.views.map((v) => (v.id === 'v2' ? { ...v, questionIds: [...v.questionIds, 'q.size', 'q.notes'] } : v)),
  };
}

export interface AdminCall {
  method: string;
  path: string;
  body?: unknown;
}

interface DraftState {
  basedOn: number | null;
  revision: number;
  definition: Definition;
  entityRevs: Record<string, { rev: number; by: string; at: string }>;
  updatedBy: string;
  updatedAt: string;
  start?: DraftStart | null;
}

export interface PublishedVersion {
  version: number;
  publishedBy: string;
  publishedAt: string;
  notes: string;
  definition: Definition;
}

const CONDITION_RULES: readonly string[] = [
  'condition-forward-reference',
  'unknown-question',
  'condition-type-mismatch',
  'unknown-option',
  'unknown-operator',
  'fact-in-question-condition',
  'routing-open-type',
];

const kindKey = (kind: string): string => kind.replace(/ (\w)/g, (_m, c: string) => c.toUpperCase());
const issueKey = (i: LintIssue): string => (i.entity ? `${kindKey(i.entity.kind)}:${i.entity.id}` : '_definition');
const issueSentence = (i: LintIssue): string => (i.entity ? `${i.entity.kind.charAt(0).toUpperCase()}${i.entity.kind.slice(1)} "${i.entity.id}": ${i.message}` : i.message);

export class FakeAdminApi {
  calls: AdminCall[] = [];
  me: MeResponse = {
    oid: ADA.oid,
    email: 'ada@example.org',
    name: ADA.name,
    roles: ['admin'],
    domains: [],
    capabilities: { scoringAvailable: true, attachmentsAvailable: true, phiWarning: true },
  };
  actor = ADA.name;
  types: AdminTypeSummary[] = [
    {
      id: 'innovation',
      label: 'Innovation',
      description: 'An idea for something new.',
      referencePrefix: 'INN',
      order: 1,
      publishedVersion: 1,
      version: 1,
      firstRequestAt: '2026-01-05T09:00:13.000Z',
      codeLocked: true,
      hasUnpublishedChanges: false,
    },
    {
      id: 'legal',
      label: 'Legal',
      description: 'Not available yet.',
      referencePrefix: 'LGL',
      order: 4,
      publishedVersion: null,
      version: 1,
      codeLocked: false,
      hasUnpublishedChanges: false,
    },
  ];
  versions = new Map<string, PublishedVersion[]>([
    ['innovation', [{ version: 1, publishedBy: ADA.name, publishedAt: '2026-01-05T09:00:00.000Z', notes: 'First version', definition: { ...innovationDefinition(), version: 1 } }]],
  ]);
  drafts = new Map<string, DraftState>();
  /** The next list-types read fails (once). */
  failTypes = false;
  /** How many of the next typed edits fail with a server error (nothing is stored). */
  failEdits = 0;
  /** Findings only the server knows (it also reads the earlier versions): added to every server check, so a test can reach 422 and 409 at publish. */
  /**
   * The routing trial: what the server would say for the draft at `revision` (it may wait, and so answer late). A trial that is not set says
   * there is nothing to try it on. `trialFailure` makes it refuse, as the server does with 404, 422 and 500.
   */
  trial: ((revision: number) => RoutingTrialResponse | Promise<RoutingTrialResponse>) | null = null;
  /** The next publish loses its answer (a server fault): `before` it was taken, `after` it was. */
  publishLost: 'before' | 'after' | null = null;
  /** The next read of the draft fails (a server fault). */
  failDraftRead = false;
  trialFailure: { code: ErrorCode; message: string; extra?: Partial<ApiErrorBody['error']> } | null = null;
  extraServerErrors: LintIssue[] = [];
  extraServerWarnings: LintIssue[] = [];
  private previous: typeof api.defaults.adapter;

  install(): void {
    this.previous = api.defaults.adapter;
    api.defaults.adapter = (config) => this.handle(config);
  }
  uninstall(): void {
    if (this.previous !== undefined) api.defaults.adapter = this.previous;
  }

  writes(): AdminCall[] {
    return this.calls.filter((c) => c.method !== 'GET');
  }
  /** The typed edits sent, in order. */
  edits(): EditRequest[] {
    return this.calls.filter((c) => c.method === 'POST' && /\/draft\/edits$/.test(c.path)).map((c) => c.body as EditRequest);
  }

  /** Open a draft of the type (as `by`), optionally with versions published already. */
  openDraft(typeId = 'innovation', by = ADA.name): DraftState {
    const latest = this.latest(typeId);
    const d: DraftState = {
      basedOn: latest?.version ?? null,
      revision: 1,
      definition: structuredClone(latest?.definition ?? { ...innovationDefinition(), typeId, version: 0 }),
      entityRevs: {},
      updatedBy: by,
      updatedAt: new Date().toISOString(),
      start: startOf('opened', by),
    };
    this.drafts.set(typeId, d);
    return d;
  }

  /** Someone else makes an edit (their change is stored under their name and the revision moves). */
  otherAdminEdit(edit: DefinitionEdit, by = BEA_ADMIN, typeId = 'innovation'): void {
    const d = this.drafts.get(typeId) ?? this.openDraft(typeId, by);
    const r = applyEdit(d.definition, edit);
    if (!r.ok) throw new Error(`fake: ${r.message}`);
    d.revision += 1;
    d.definition = r.definition;
    d.entityRevs[r.entity] = { rev: d.revision, by, at: new Date().toISOString() };
    d.updatedBy = by;
    this.refreshFlags();
  }

  /** Another administrator (or this one, in another window) discards the draft. */
  otherAdminDiscards(by = BEA_ADMIN, typeId = 'innovation'): void {
    const { revision } = this.draftOf(typeId);
    Object.assign(this.openDraft(typeId, by), { revision: revision + 1, start: startOf('discarded', by) });
    this.refreshFlags();
  }

  /** Another administrator publishes the draft as the next version, with their own note. */
  otherAdminPublishes(notes = 'Theirs', by = BEA_ADMIN, typeId = 'innovation'): number {
    const d = this.drafts.get(typeId) ?? this.openDraft(typeId, by);
    const version = (this.latest(typeId)?.version ?? 0) + 1;
    this.versions.set(typeId, [
      ...(this.versions.get(typeId) ?? []),
      { version, publishedBy: by, publishedAt: new Date().toISOString(), notes, definition: { ...structuredClone(d.definition), version } },
    ]);
    d.revision += 1;
    d.basedOn = version;
    this.refreshFlags();
    return version;
  }

  draftOf(typeId = 'innovation'): DraftState {
    const d = this.drafts.get(typeId);
    if (!d) throw new Error('fake: no draft');
    return d;
  }

  private latest(typeId: string): PublishedVersion | undefined {
    const all = this.versions.get(typeId) ?? [];
    return all[all.length - 1];
  }

  private refreshFlags(): void {
    for (const t of this.types) {
      const d = this.drafts.get(t.id);
      const latest = this.latest(t.id);
      t.hasUnpublishedChanges = d !== undefined && (latest === undefined ? true : !diffDefinitions(latest.definition, d.definition).isEmpty);
      t.publishedVersion = latest?.version ?? null;
    }
  }

  private fail(config: InternalAxiosRequestConfig, code: ErrorCode, message: string, extra: Partial<ApiErrorBody['error']> = {}): never {
    const status = ERROR_STATUS[code];
    const body: ApiErrorBody = { error: { code, message, ...extra } };
    throw new AxiosError(message, String(status), config, {}, { data: body, status, statusText: '', headers: {}, config });
  }
  private ok<T>(config: InternalAxiosRequestConfig, data: T, status = 200) {
    return { data, status, statusText: 'OK', headers: {}, config, request: {} };
  }

  private view(typeId: string, d: DraftState): DraftView {
    return {
      typeId,
      basedOnVersion: d.basedOn,
      revision: d.revision,
      dirty: this.dirty(typeId, d),
      updatedBy: d.updatedBy,
      updatedAt: d.updatedAt,
      entityRevs: structuredClone(d.entityRevs),
      definition: structuredClone(d.definition),
      ...(d.start !== undefined ? { start: d.start } : {}),
    };
  }
  private dirty(typeId: string, d: DraftState): boolean {
    const latest = this.latest(typeId);
    return latest === undefined ? true : !diffDefinitions(latest.definition, d.definition).isEmpty;
  }
  private lintOf(typeId: string, d: DraftState): AdminLintResponse {
    const previous = (this.versions.get(typeId) ?? []).map((v) => v.definition);
    const result = lintDefinition(d.definition, { previousVersions: previous });
    const errors = [...result.errors, ...this.extraServerErrors];
    return { errors, warnings: [...result.warnings, ...this.extraServerWarnings], revision: d.revision, canPublish: errors.length === 0 };
  }

  private async handle(config: InternalAxiosRequestConfig) {
    const method = (config.method ?? 'get').toUpperCase();
    const path = (config.url ?? '').replace(/^\/api/, '').split('?')[0] ?? '';
    const body: unknown = typeof config.data === 'string' && config.data ? JSON.parse(config.data) : config.data;
    this.calls.push({ method, path, body });

    if (method === 'GET' && path === '/me') return this.ok(config, this.me);
    if (!path.startsWith('/admin/')) this.fail(config, 'NOT_FOUND', `fake: no route ${method} ${path}`);
    if (!this.me.roles.includes('admin')) this.fail(config, 'FORBIDDEN', 'This is for administrators.');

    if (path === '/admin/types') {
      if (method === 'GET') {
        if (this.failTypes) {
          this.failTypes = false;
          this.fail(config, 'INTERNAL', 'The list could not be read.');
        }
        this.refreshFlags();
        return this.ok(config, { items: this.types });
      }
      const req = body as CreateTypeRequest;
      const fieldErrors: Record<string, string[]> = {};
      if (!/^[a-z][a-z0-9-]*$/.test(req.id ?? '')) fieldErrors['id'] = ['Use lower case letters, digits and dashes.'];
      if (!/^[A-Za-z]{2,4}$/.test(req.referencePrefix ?? '')) fieldErrors['referencePrefix'] = ['The code must be 2 to 4 letters.'];
      if (Object.keys(fieldErrors).length > 0) this.fail(config, 'VALIDATION', 'Some details are not valid.', { fieldErrors });
      if (this.types.some((t) => t.id === req.id)) this.fail(config, 'CONFLICT', `There is already a request type with the id "${req.id}".`);
      if (this.types.some((t) => t.referencePrefix === req.referencePrefix.toUpperCase()))
        this.fail(config, 'CONFLICT', `The code ${req.referencePrefix.toUpperCase()} is already used by another request type.`);
      const created: AdminTypeSummary = {
        id: req.id,
        label: req.label,
        description: req.description,
        referencePrefix: req.referencePrefix.toUpperCase(),
        order: this.types.length + 1,
        publishedVersion: null,
        version: 1,
        codeLocked: false,
        hasUnpublishedChanges: false,
      };
      this.types.push(created);
      return this.ok(config, created, 201);
    }

    const m = /^\/admin\/types\/([^/]+)(?:\/(draft(?:\/(?:edits|lint|diff|explain|routing-trial|publish|discard|import-library))?|versions(?:\/\d+)?))?$/.exec(path);
    if (!m) this.fail(config, 'NOT_FOUND', `fake: no route ${method} ${path}`);
    const typeId = decodeURIComponent(m[1] ?? '');
    const sub = m[2] ?? '';
    const type = this.types.find((t) => t.id === typeId);
    if (!type) this.fail(config, 'NOT_FOUND', 'That request type does not exist.');

    if (sub === 'draft' && method === 'GET') {
      if (this.failDraftRead) {
        this.failDraftRead = false;
        this.fail(config, 'INTERNAL', 'The server had a problem.');
      }
      const d = this.drafts.get(typeId);
      return this.ok(config, { typeId, draft: d ? this.view(typeId, d) : null });
    }
    if (sub === 'draft' && method === 'POST') {
      const had = this.drafts.has(typeId);
      const d = this.drafts.get(typeId) ?? this.openDraft(typeId);
      return this.ok(config, { typeId, draft: this.view(typeId, d), created: !had }, had ? 200 : 201);
    }
    if (sub === 'versions' && method === 'GET') {
      const all = this.versions.get(typeId) ?? [];
      const items: VersionSummary[] = [...all]
        .reverse()
        .map((v, i) => ({ version: v.version, publishedBy: v.publishedBy, publishedAt: v.publishedAt, notes: v.notes, isLatest: i === 0 }));
      return this.ok(config, { typeId, items });
    }
    const vm = /^versions\/(\d+)$/.exec(sub);
    if (vm && method === 'GET') {
      const all = this.versions.get(typeId) ?? [];
      const at = all.findIndex((v) => v.version === Number(vm[1]));
      const v = all[at];
      if (!v) this.fail(config, 'NOT_FOUND', 'That version was never published.');
      const prev = at > 0 ? all[at - 1] : undefined;
      return this.ok(config, {
        typeId,
        version: v.version,
        publishedBy: v.publishedBy,
        publishedAt: v.publishedAt,
        notes: v.notes,
        isLatest: at === all.length - 1,
        definition: v.definition,
        diff: prev ? diffDefinitions(prev.definition, v.definition) : null,
      });
    }

    const d = this.drafts.get(typeId);
    if (!d) this.fail(config, 'NOT_FOUND', 'There is no open draft for this request type.');

    if (sub === 'draft/edits') {
      const req = body as EditRequest;
      if (this.failEdits > 0) {
        this.failEdits -= 1;
        this.fail(config, 'INTERNAL', 'The server had a problem.');
      }
      const entity = entityKeyOf(req.edit);
      const anew = beganAnew(d, this.actor, req);
      if (anew !== null) this.fail(config, 'CONFLICT', anew, { entity: req.draftId === undefined ? entity : 'draft', currentVersion: d.revision });
      const seen = d.entityRevs[entity];
      if (seen && seen.rev > req.baseRevision) {
        const message = `${seen.by} changed ${describeEntityKey(entity)} at ${new Date().toISOString()}, after you opened it. Reload it to see their change, then redo yours.`;
        this.fail(config, 'CONFLICT', message, { entity, currentVersion: d.revision, fieldErrors: { [entity]: [message] } });
      }
      const r = applyEdit(d.definition, req.edit);
      if (!r.ok) this.fail(config, r.code === 'NOT_FOUND' ? 'NOT_FOUND' : 'VALIDATION', r.message, { fieldErrors: { [entity]: [r.message] } });
      const bad = lintDefinition(r.definition).errors.filter((i) => CONDITION_RULES.includes(i.rule) && issueKey(i) === r.entity);
      const wasBad = lintDefinition(d.definition)
        .errors.filter((i) => CONDITION_RULES.includes(i.rule) && issueKey(i) === r.entity)
        .map((i) => i.message);
      const fresh = bad.filter((i) => !wasBad.includes(i.message));
      if (fresh.length > 0) this.fail(config, 'VALIDATION', fresh[0]!.message, { fieldErrors: { [r.entity]: fresh.map((i) => i.message) } });
      d.revision += 1;
      d.definition = r.definition;
      d.entityRevs[r.entity] = { rev: d.revision, by: this.actor, at: new Date().toISOString() };
      d.updatedBy = this.actor;
      d.updatedAt = new Date().toISOString();
      this.refreshFlags();
      return this.ok(config, { draft: this.view(typeId, d), entity: r.entity, lint: this.lintOf(typeId, d) });
    }
    if (sub === 'draft/import-library') {
      const req = body as ImportLibraryRequest;
      const item = getLibraryItem(req.itemId);
      const closure = libraryClosure(req.itemId);
      if (!item || !closure) this.fail(config, 'NOT_FOUND', `There is no library item "${req.itemId}".`);
      const toView = req.target.kind === 'view' ? req.target : null;
      const keepEdit = (e: DefinitionEdit): boolean => !(toView && e.op === 'add' && (e.collection === 'view' || e.collection === 'doorRequirement'));
      if (toView && !d.definition.views.some((v) => v.id === toView.viewId)) this.fail(config, 'NOT_FOUND', `There is no view "${toView.viewId}" in this draft.`);
      const first = (i: { edits: DefinitionEdit[] }) => i.edits.find((e) => e.op === 'add');
      const present = (i: { edits: DefinitionEdit[] }): boolean => {
        const e = first(i);
        const r = e ? applyEdit(d.definition, e) : null;
        return r !== null && !r.ok && r.code === 'DUPLICATE';
      };
      if (present(item)) this.fail(config, 'DUPLICATE', `"${item.label}" is already in this draft.`);
      const imported: string[] = [];
      const already: string[] = [];
      let def = d.definition;
      const entities: string[] = [];
      for (const c of closure) {
        if (c.id !== item.id && present(c)) {
          already.push(c.id);
          continue;
        }
        imported.push(c.id);
        const edits = toView
          ? c.edits.filter(keepEdit).map((e): DefinitionEdit => (e.op === 'add' && e.collection === 'question' ? { ...e, item: { ...e.item, scope: 'request' } } : e))
          : c.edits;
        const itemView = c.edits.find((e) => e.op === 'add' && e.collection === 'view');
        const extra: DefinitionEdit[] =
          toView && c.id === item.id && itemView && itemView.op === 'add' && itemView.collection === 'view'
            ? itemView.item.questionIds.map((questionId): DefinitionEdit => ({ op: 'viewAddQuestion', viewId: toView.viewId, questionId }))
            : [];
        for (const e of [...edits, ...extra]) {
          const r = applyEdit(def, e);
          if (!r.ok) this.fail(config, 'VALIDATION', r.message);
          def = r.definition;
          if (!entities.includes(r.entity)) entities.push(r.entity);
        }
      }
      d.revision += 1;
      d.definition = def;
      for (const e of entities) d.entityRevs[e] = { rev: d.revision, by: this.actor, at: new Date().toISOString() };
      d.updatedBy = this.actor;
      this.refreshFlags();
      return this.ok(config, { draft: this.view(typeId, d), importedItemIds: imported, alreadyPresentItemIds: already, entities, lint: this.lintOf(typeId, d) });
    }
    if (sub === 'draft/lint') return this.ok(config, this.lintOf(typeId, d));
    if (sub === 'draft/diff') {
      const latest = this.latest(typeId);
      const empty = { entries: [], counts: { added: 0, removed: 0, changed: 0 }, isEmpty: true };
      return this.ok(config, { typeId, revision: d.revision, comparedTo: latest?.version ?? null, diff: latest ? diffDefinitions(latest.definition, d.definition) : empty });
    }
    if (sub === 'draft/explain') {
      const req = body as ExplainRequest;
      const e = explain(req.condition, { answers: req.answers, ...(req.facts ? { facts: req.facts } : {}) });
      const labelOf = (id: string): string => d.definition.questions.find((q) => q.id === id)?.label ?? id;
      const leaves = e.leaves.map((l) => ({
        result: l.result,
        text: `"${labelOf((l.ref as { answer?: string } | undefined)?.answer ?? '')}" ${l.actual === undefined ? 'was not answered' : `was answered ${String(l.actual)}`}, so the rule is ${l.result === true ? 'met' : l.result === false ? 'not met' : 'undecided'}.`,
      }));
      return this.ok(config, {
        result: e.result,
        summary: e.result === UNKNOWN ? 'The sample answers do not decide it yet.' : e.result ? 'The rule is met.' : 'The rule is not met.',
        leaves,
      });
    }
    if (sub === 'draft/routing-trial') {
      if (this.trialFailure) this.fail(config, this.trialFailure.code, this.trialFailure.message, this.trialFailure.extra);
      const at = d.revision;
      return this.ok(config, await (this.trial ? this.trial(at) : { revision: at, tried: 0, undecided: 0, perDomain: [], changed: [] }));
    }
    if (sub === 'draft/discard') {
      this.otherAdminDiscards(this.actor, typeId);
      return this.ok(config, { typeId, draft: this.view(typeId, this.draftOf(typeId)) });
    }
    if (sub === 'draft/publish') {
      const lost = this.publishLost;
      this.publishLost = null;
      if (lost === 'before') this.fail(config, 'INTERNAL', 'The server had a problem.');
      const req = body as PublishRequest;
      if (req.baseRevision !== d.revision || beganAnew(d, this.actor, req) !== null) this.fail(config, 'CONFLICT', 'The draft changed since you last looked.', { currentVersion: d.revision });
      const latest = this.latest(typeId);
      const diff = latest ? diffDefinitions(latest.definition, d.definition) : null;
      if (diff?.isEmpty) this.fail(config, 'REQUIREMENT_UNMET', 'There are no changes to publish.', { blockedBy: ['There are no changes to publish.'] });
      const lint = this.lintOf(typeId, d);
      if (lint.errors.length > 0) {
        const fieldErrors: Record<string, string[]> = {};
        for (const e of lint.errors) (fieldErrors[issueKey(e)] ??= []).push(e.message);
        this.fail(config, 'UNPROCESSABLE', 'The draft has errors, so it cannot be published.', { blockedBy: lint.errors.map(issueSentence), fieldErrors });
      }
      if (lint.warnings.length > 0 && req.acknowledgeWarnings !== true) {
        this.fail(config, 'REQUIREMENT_UNMET', 'The draft has warnings that need to be acknowledged.', { blockedBy: lint.warnings.map(issueSentence) });
      }
      const version = (latest?.version ?? 0) + 1;
      const published: PublishedVersion = {
        version,
        publishedBy: this.actor,
        publishedAt: new Date().toISOString(),
        notes: req.notes ?? '',
        definition: { ...structuredClone(d.definition), version },
      };
      this.versions.set(typeId, [...(this.versions.get(typeId) ?? []), published]);
      // As the server does: the draft goes on from the new version and keeps the revisions of its items.
      d.revision += 1;
      d.basedOn = version;
      this.refreshFlags();
      const counts = diff?.counts ?? { added: 0, removed: 0, changed: 0 };
      if (lost === 'after') this.fail(config, 'INTERNAL', 'The server had a problem.');
      return this.ok(config, { typeId, version, publishedAt: published.publishedAt, warnings: lint.warnings, diffCounts: counts, draft: this.view(typeId, d) });
    }
    return this.fail(config, 'NOT_FOUND', `fake: no route ${method} ${path}`);
  }
}
