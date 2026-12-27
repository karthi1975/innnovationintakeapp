// Admin API (ARCH "API surface" and "Definition lifecycle", T15): create a request type, open a draft of its definition,
// make typed edits, lint, preview, diff against the published version, publish, discard, list versions.
// Pure types: the server and the editor both import them. Every route needs the `admin` role (403 otherwise).
//
// Concurrency (entity revisions). A draft has one `revision`, which goes up by one with every change. Every edit carries
// the `baseRevision` the editor last saw. The server refuses an edit with 409 `CONFLICT` (`error.entity` = the entity key,
// `error.currentVersion` = the draft's current revision, `error.fieldErrors[entityKey]` = who changed it and when) only
// when someone else changed THE SAME entity after that revision; edits to different entities all succeed.
// The revision starts over when the sample data is loaded again, and a discard forgets who changed what. `draft.start` says how the draft began;
// a page sends its `id` back as `draftId`. An edit made on an earlier draft is refused with 409 `CONFLICT` and `error.entity` = 'draft' (without
// `draftId`, from an older page: only when `baseRevision` is higher than the draft's revision, with the entity key). One's own discard refuses nothing.
// Publish needs `baseRevision` equal to the current revision, so nothing unseen is ever published.
//
// Errors beyond the common ones: 400 `VALIDATION` (a code that is not 2 to 4 letters, a malformed edit, a condition the
// engine cannot evaluate; `fieldErrors` names the entity), 404 `NOT_FOUND`, 409 `CONFLICT` (stale revision or catalog
// version, a type id or code already taken, a code change after the first request), 409 `REQUIREMENT_UNMET` (publish with
// unacknowledged warnings, or with nothing to publish; `blockedBy` lists them), 422 `UNPROCESSABLE` (publish while lint
// reports errors; `blockedBy` holds one plain sentence per error and `fieldErrors` groups the messages by entity key).
import type { AnswerValue, Condition, Definition, Literal, QuestionId, TypeId } from '../definitions/types.ts';
import type { DefinitionEdit } from '../definitions/edits.ts';
import type { DefinitionDiff } from '../engine/diff/diff.ts';
import type { Truth } from '../engine/condition/evaluate.ts';
import type { LintIssue, LintResult } from '../lint/types.ts';
import type { DraftStart, EntityRevision, IsoTimestamp } from '../ports/models.ts';

// ── request types (the catalog) ──

/** One row of the admin catalog. */
export interface AdminTypeSummary {
  id: TypeId;
  label: string;
  description: string;
  /** 2 to 4 letters, upper case. Fixed once `firstRequestAt` is set (D-50). */
  referencePrefix: string;
  order: number;
  /** Latest published version, or null: listed, cannot be started. */
  publishedVersion: number | null;
  /** Pass this back as `expectedVersion` when updating the type. */
  version: number;
  /** Set when the first request is submitted. */
  firstRequestAt?: IsoTimestamp;
  /** True once the code can no longer change. */
  codeLocked: boolean;
  /** True while the draft holds unpublished changes. */
  hasUnpublishedChanges: boolean;
}

/** GET /api/admin/types */
export interface AdminTypesResponse {
  items: AdminTypeSummary[];
}

/** POST /api/admin/types. 201. `id` is lower case letters, digits and dashes. 409 when the id or the code is already used. */
export interface CreateTypeRequest {
  id: TypeId;
  label: string;
  description: string;
  /** 2 to 4 letters (400 otherwise); stored upper case. */
  referencePrefix: string;
  /** Default: after the last type. */
  order?: number | undefined;
}
export type CreateTypeResponse = AdminTypeSummary;

/** PUT /api/admin/types/{typeId}. Send only what changes. 409 for a stale `expectedVersion` or a code change after the first request. */
export interface UpdateTypeRequest {
  expectedVersion: number;
  label?: string | undefined;
  description?: string | undefined;
  referencePrefix?: string | undefined;
  order?: number | undefined;
}
export type UpdateTypeResponse = AdminTypeSummary;

// ── the draft ──

/** The draft with everything the editor needs to render the form live (preview) and to show who changed what. */
export interface DraftView {
  typeId: TypeId;
  /** The published version the draft started from; null for a type that has never been published. */
  basedOnVersion: number | null;
  /** Goes up by one with every change; the `baseRevision` of the next edit. */
  revision: number;
  /** True while the draft differs from what was last published or discarded. */
  dirty: boolean;
  updatedBy: string;
  updatedAt: IsoTimestamp;
  /** Entity key to its last change. */
  entityRevs: Record<string, EntityRevision>;
  /** How this draft began; null when that is not known (stored before it was kept). Absent from a server that does not tell. */
  start?: DraftStart | null;
  /** The whole definition as edited. May be invalid while it is being edited (see lint). */
  definition: Definition;
}

/** GET /api/admin/types/{typeId}/draft. `draft` is null until one is opened (POST the same path, or send a first edit). */
export interface DraftResponse {
  typeId: TypeId;
  draft: DraftView | null;
}

/** POST /api/admin/types/{typeId}/draft. Opens the draft from the latest published version (or an empty definition). Idempotent. */
export type OpenDraftResponse = { typeId: TypeId; draft: DraftView; created: boolean };

/** POST /api/admin/types/{typeId}/draft/edits. One edit changes one entity. See `DefinitionEdit` for the operations. */
export interface EditRequest {
  baseRevision: number;
  /** `draft.start.id` of the draft the edit was made on (null when it had none). Left out: not compared. */
  draftId?: string | null | undefined;
  edit: DefinitionEdit;
}
export interface EditResponse {
  /** The draft after the edit. */
  draft: DraftView;
  /** The entity key that was changed, e.g. `question:q.name`. */
  entity: string;
  /** Lint of the draft after the edit, so the panel updates with the same response. */
  lint: AdminLintResponse;
}

// ── instrument library import (ARCH-door-requirements ADR-D11) ──

/** Where an imported library item goes: a door requirement, or the questions of one of this type's own views. */
export type ImportTarget = { kind: 'door' } | { kind: 'view'; viewId: string };

/**
 * POST /api/admin/types/{typeId}/draft/import-library. Admin only. Applies the item, and what it requires that the draft
 * does not have yet, as ONE change of the draft (the draft revision goes up by one; every entity touched gets that revision).
 * `door`: the item arrives as it is declared (door questions, views, requirements), all inactive and undecided.
 * `view`: only items that have a question view; its questions become request questions (`scope: 'request'`) listed at the
 * end of the named view; no door requirement is added; context answers the item names are left out.
 * Nothing is activated or published. Errors: 403, 404 (no such type, item or view), 400 (the item cannot go to a view),
 * 409 `DUPLICATE` (the item is already in the draft; nothing is written).
 */
export interface ImportLibraryRequest {
  itemId: string;
  target: ImportTarget;
}
export interface ImportLibraryResponse {
  /** The draft after the import. */
  draft: DraftView;
  /** Item ids applied now, requirements first. */
  importedItemIds: string[];
  /** Required items that were already in the draft and were left alone. */
  alreadyPresentItemIds: string[];
  /** Every entity key the import changed. */
  entities: string[];
  /** Lint of the draft after the import. */
  lint: AdminLintResponse;
}

// ── lint ──

/** POST /api/admin/types/{typeId}/draft/lint: the server is the authority (it knows earlier versions and runs routing examples). */
export interface AdminLintResponse extends LintResult {
  revision: number;
  /** True when there are no errors. Warnings still need acknowledging at publish. */
  canPublish: boolean;
}

// ── diff ──

/** GET /api/admin/types/{typeId}/draft/diff: the draft against the latest published version. */
export interface DraftDiffResponse {
  typeId: TypeId;
  revision: number;
  /** The version compared against; null for a type with no published version (everything is "added"). */
  comparedTo: number | null;
  diff: DefinitionDiff;
}

// ── publish ──

/** POST /api/admin/types/{typeId}/draft/publish. */
export interface PublishRequest {
  baseRevision: number;
  /** As for an edit: a draft that began anew is not published unseen, also when its number is the same. */
  draftId?: string | null | undefined;
  notes?: string | undefined;
  /** Required `true` when lint reports warnings. */
  acknowledgeWarnings?: boolean | undefined;
}
export interface PublishResponse {
  typeId: TypeId;
  /** The new version number, n + 1. Requests already started stay on the version they were pinned to (D-28). */
  version: number;
  publishedAt: IsoTimestamp;
  warnings: LintIssue[];
  diffCounts: { added: number; removed: number; changed: number };
  /** The draft after publishing: clean, based on the new version. */
  draft: DraftView;
}

// ── discard ──

/** POST /api/admin/types/{typeId}/draft/discard. Resets the draft to the latest published version; published versions are never touched. */
export type DiscardResponse = DraftResponse;

// ── explain a condition on sample answers ──

/** POST /api/admin/types/{typeId}/draft/explain. 400 when the condition is malformed or reads something that does not exist. */
export interface ExplainRequest {
  condition: Condition;
  /** Sample answers to try the condition on. */
  answers: Record<QuestionId, AnswerValue>;
  /** Sample values of derived facts, for routing and workflow conditions. */
  facts?: Record<string, Literal> | undefined;
}
export interface ExplainedLeaf {
  result: Truth;
  /** One plain sentence, e.g. `"Is patient information involved?" was answered Yes, so "Patient information is involved" is met.` */
  text: string;
}
export interface ExplainResponse {
  result: Truth;
  /** One plain sentence for the whole condition. */
  summary: string;
  /** The leaves that decided the result. */
  leaves: ExplainedLeaf[];
}

// ── try the draft's rules on sent requests (ARCH-all-screens ADR-S9): GET /api/admin/types/{typeId}/draft/routing-trial?domain ──

export type { RoutingTrialChange, RoutingTrialQuery, RoutingTrialResponse } from './routingTrial.ts';

// ── versions ──

export interface VersionSummary {
  version: number;
  publishedBy: string;
  publishedAt: IsoTimestamp;
  notes: string;
  /** Counts of the changes this version made against the one before it; absent for the first version and for old ones that did not keep them. */
  diffCounts?: { added: number; removed: number; changed: number };
  /** True for the version new requests start on. */
  isLatest: boolean;
}

/** GET /api/admin/types/{typeId}/versions. Newest first. */
export interface VersionsResponse {
  typeId: TypeId;
  items: VersionSummary[];
}

/** GET /api/admin/types/{typeId}/versions/{version}. 404 for a version that was never published. `diff` is against the version before (null for version 1). */
export interface VersionDetailResponse extends VersionSummary {
  typeId: TypeId;
  definition: Definition;
  diff: DefinitionDiff | null;
}

// ── move one request to another definition version (D-28) ──

/**
 * POST /api/admin/submissions/{id}/definition-upgrade. Admin only (matrix row `moveDefinitionVersion`).
 * Every request keeps its definition version until an Admin moves it, with a reason, to another PUBLISHED version of
 * the same type (earlier or later). Answers are matched by question id; an answer whose question is not in the target
 * version moves to `retiredAnswers` (kept, not shown) and its published copy and provenance are dropped; follow-ups,
 * routing decisions and domain reviews are untouched (a routing confirmation that no longer matches shows as stale).
 *
 * Errors: 401, 403 (not an admin), 404 (no such request, or the target is not a published version of its type),
 * 409 `REASON_REQUIRED` (blank reason), 409 `CONFLICT` (stale `expectedVersion`; `currentVersion`), 409
 * `REQUIREMENT_UNMET` (already on that version, or the request's current stage does not exist in the target; `blockedBy`),
 * 422 `UNPROCESSABLE` (the stored answers would be invalid under the target; `blockedBy` has one sentence per problem
 * and `fieldErrors` the messages by question id). Nothing is written on a refusal. One staff-only history event
 * `definitionUpgraded` records from, to and the reason.
 */
export interface DefinitionUpgradeRequest {
  toVersion: number;
  reason: string;
  expectedVersion: number;
}

export interface DefinitionUpgradeResponse {
  /** The request's new version (it goes up by one). */
  version: number;
  fromVersion: number;
  toVersion: number;
  updatedAt: IsoTimestamp;
  /** Questions whose answers moved to `retiredAnswers` because the target version has no such question. */
  retiredQuestionIds: QuestionId[];
}
