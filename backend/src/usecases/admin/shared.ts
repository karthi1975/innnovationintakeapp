// Pieces the admin use-cases share: the admin check, lint with server context, and the plain-language error shapes.
import type { AdminLintResponse, DraftView } from '@intake/shared/api/admin';
import type { ErrorCode, FieldErrors } from '@intake/shared/api/common';
import type { Definition, TypeId } from '@intake/shared/definitions/types';
import { runRoutingExamples } from '@intake/shared/engine/routing/examples';
import { lintDefinition } from '@intake/shared/lint/lint';
import type { LintIssue, RunRoutingExamples } from '@intake/shared/lint/types';
import { can } from '@intake/shared/policy/index';
import type { AuthContext, CatalogEntry, DefinitionDraft, DraftStart } from '@intake/shared/ports/models';
import { DomainError, notFound } from '../../http/domainError.ts';
import type { AdminDeps } from './deps.ts';

/** Every admin route runs through here, so a missing pipeline check can never open one (ARCH "Authorization"). */
export function requireAdmin(actor: AuthContext): void {
  const decision = can('editDefinition', actor);
  if (!decision.allowed) throw new DomainError(decision.code as ErrorCode, decision.reasons[0] ?? "You don't have access to do this.");
}

export async function requireType(deps: AdminDeps, typeId: TypeId): Promise<CatalogEntry> {
  const entry = await deps.definitions.getCatalogEntry(typeId);
  if (!entry) throw notFound('That request type does not exist.');
  return entry;
}

/** The shape of a definition nobody has written anything into yet. */
export function emptyDefinition(typeId: TypeId): Definition {
  return {
    typeId,
    version: 0,
    sections: [],
    questions: [],
    views: [],
    domains: [],
    routing: { rules: [], derivedFacts: [], examples: [] },
    workflow: { initial: '', stages: [], transitions: [] },
    rubrics: [],
    aiTasks: [],
  };
}

/** The definition a new draft starts from: the latest published version, or an empty one. */
export async function baseDefinition(deps: AdminDeps, entry: CatalogEntry): Promise<{ definition: Definition; basedOnVersion: number | null }> {
  const published = await deps.definitions.getPublished(entry.id);
  if (!published) return { definition: emptyDefinition(entry.id), basedOnVersion: null };
  return { definition: structuredClone(published), basedOnVersion: published.version };
}

export const toDraftView = (draft: DefinitionDraft): DraftView => ({
  typeId: draft.typeId,
  basedOnVersion: draft.basedOnVersion,
  revision: draft.revision,
  dirty: draft.dirty,
  updatedBy: draft.updatedBy,
  updatedAt: draft.updatedAt,
  entityRevs: draft.entityRevs ?? {},
  start: draft.start ?? null,
  definition: draft.body,
});

export const startOf = (deps: AdminDeps, actor: AuthContext, reason: DraftStart['reason']): DraftStart => ({ id: deps.ids.ulid(), reason, by: actor.name, at: deps.clock.now() });

/**
 * Whether what is sent was made on another draft than this one: the number is one this draft never had (its data was loaded again), or its `draftId`
 * is that of a draft before it. A page that sends no `draftId` is judged by the number alone. The person's own discard is no news to them, and the
 * revisions go on over a discard, so the item is still judged as usual.
 */
export function madeOnAnotherDraft(draft: DefinitionDraft, actor: AuthContext, input: { baseRevision: number; draftId?: string | null | undefined }): boolean {
  if (input.baseRevision > draft.revision) return true;
  if (input.draftId === undefined || input.draftId === (draft.start?.id ?? null)) return false;
  return !(draft.start?.reason === 'discarded' && draft.start.by === actor.name);
}

const examples: RunRoutingExamples = (def) =>
  runRoutingExamples(def)
    .filter((o) => !o.passed)
    .map((o) => ({ exampleId: o.id, message: o.diff.join('; ') }));

/** The server's lint: against every earlier published version, running the routing examples. */
export async function lintOnServer(deps: AdminDeps, typeId: TypeId, definition: Definition, revision: number): Promise<AdminLintResponse> {
  const versions = await deps.definitions.listVersions(typeId);
  const previousVersions = (await Promise.all(versions.map((v) => deps.definitions.getPublished(typeId, v)))).filter((d): d is Definition => d !== null);
  const result = lintDefinition(definition, { previousVersions, runRoutingExamples: examples, deployed: !deps.capabilities.scoringAvailable });
  return { ...result, revision, canPublish: result.errors.length === 0 };
}

/** `routing rule` becomes `routingRule`, the spelling of an entity key. */
const kindKey = (kind: string): string => kind.replace(/ (\w)/g, (_m, c: string) => c.toUpperCase()).replace(/^AI task$/, 'aiTask');

export const issueKey = (issue: LintIssue): string => (issue.entity ? `${kindKey(issue.entity.kind)}:${issue.entity.id}` : '_definition');

/** One plain sentence that names the entity: `Question "q.name": ...`. */
export function issueSentence(issue: LintIssue): string {
  if (!issue.entity) return issue.message;
  const kind = issue.entity.kind.charAt(0).toUpperCase() + issue.entity.kind.slice(1);
  return `${kind} "${issue.entity.id}": ${issue.message}`;
}

export function groupByEntity(issues: readonly LintIssue[]): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of issues) (out[issueKey(issue)] ??= []).push(issue.message);
  return out;
}
