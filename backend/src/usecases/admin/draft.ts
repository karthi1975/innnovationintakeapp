// The shared draft of a type's definition (ARCH "Definition lifecycle"): open, typed edits, discard, preview, lint, diff.
// There is one draft per type. Each edit changes one entity and carries the revision the editor last saw; the server
// refuses it only when someone else changed THAT entity since (entity revisions). Two admins editing different
// questions both succeed, because the loser of a storage race re-reads and re-checks instead of failing.
import type { DiscardResponse, DraftDiffResponse, DraftResponse, EditRequest, EditResponse, OpenDraftResponse, AdminLintResponse } from '@intake/shared/api/admin';
import { applyEdit, describeEntityKey, editedItem, entityKeyOf, ID_FIELD, type DefinitionEdit, type EditCollection } from '@intake/shared/definitions/edits';
import type { DoorRequirement } from '@intake/shared/definitions/doors';
import type { Definition, Question, Transition } from '@intake/shared/definitions/types';
import { diffDefinitions } from '@intake/shared/engine/diff/diff';
import { checkCondition, type ConditionScope } from '@intake/shared/lint/conditions';
import { createContext } from '@intake/shared/lint/context';
import { ConflictError } from '@intake/shared/ports/errors';
import type { AuthContext, CatalogEntry, DefinitionDraft, EntityRevision } from '@intake/shared/ports/models';
import { DomainError, invalid, notFound } from '../../http/domainError.ts';
import type { AdminDeps } from './deps.ts';
import { ITEM_SCHEMAS, schemaMessages } from './itemSchemas.ts';
import { baseDefinition, lintOnServer, madeOnAnotherDraft, requireAdmin, requireType, startOf, toDraftView } from './shared.ts';

/** How often an edit re-reads the draft after losing a storage race before it gives up. */
const MAX_RETRIES = 12;

export async function getDraft(deps: AdminDeps, actor: AuthContext, typeId: string): Promise<DraftResponse> {
  requireAdmin(actor);
  await requireType(deps, typeId);
  const draft = await deps.definitionStore.getDraft(typeId);
  return { typeId, draft: draft ? toDraftView(draft) : null };
}

export async function createDraft(deps: AdminDeps, actor: AuthContext, entry: CatalogEntry): Promise<{ draft: DefinitionDraft; created: boolean }> {
  const existing = await deps.definitionStore.getDraft(entry.id);
  if (existing) return { draft: existing, created: false };
  const { definition, basedOnVersion } = await baseDefinition(deps, entry);
  try {
    const saved = await deps.definitionStore.saveDraft(
      { typeId: entry.id, body: definition, basedOnVersion, revision: 0, dirty: false, updatedBy: actor.name, updatedAt: deps.clock.now(), entityRevs: {}, start: startOf(deps, actor, 'opened') },
      null,
    );
    return { draft: saved, created: true };
  } catch (error) {
    if (!(error instanceof ConflictError)) throw error;
    const winner = await deps.definitionStore.getDraft(entry.id);
    if (!winner) throw error;
    return { draft: winner, created: false };
  }
}

/** Opens the draft from the latest published version (or an empty definition). Opening again changes nothing. */
export async function openDraft(deps: AdminDeps, actor: AuthContext, typeId: string): Promise<OpenDraftResponse> {
  requireAdmin(actor);
  const entry = await requireType(deps, typeId);
  const { draft, created } = await createDraft(deps, actor, entry);
  return { typeId, draft: toDraftView(draft), created };
}

// ── what an edit must keep true ──

type Scoped = { condition: unknown; scope: ConditionScope; path: string };

/** The conditions an edited entity carries, with where each may read from. */
function conditionsOf(collection: EditCollection, item: unknown): Scoped[] {
  if (item === null || typeof item !== 'object') return [];
  if (collection === 'question') {
    const q = item as Question;
    const out: Scoped[] = [];
    const scope = { kind: 'question', ownerId: q.id } as const;
    if (q.visibleWhen !== undefined) out.push({ condition: q.visibleWhen, scope, path: 'visibleWhen' });
    if (typeof q.required === 'object' && q.required !== null) out.push({ condition: q.required, scope: { ...scope, decides: 'required' }, path: 'required' });
    return out;
  }
  if (collection === 'routingRule') {
    const r = item as { mode?: string; when?: unknown; pass?: 1 | 2 };
    return r.mode === 'computed' && r.when !== undefined ? [{ condition: r.when, scope: { kind: 'routing', pass: r.pass === 2 ? 2 : 1 }, path: 'when' }] : [];
  }
  if (collection === 'transition') {
    const t = item as Transition;
    const inList = (reqs: Transition['requires'], at: string): Scoped[] =>
      reqs.flatMap((req, i) => ('condition' in req ? [{ condition: req.condition, scope: { kind: 'workflow' }, path: `${at}requires[${i}].condition` }] : []));
    return [...inList(t.requires, ''), ...(t.branches ?? []).flatMap((b, i) => inList(b.requires, `branches[${i}].`))];
  }
  if (collection === 'doorRequirement') {
    // Only while it is switched on, as the linter does: a broken condition must never stop an admin from switching the requirement off.
    const { status, settings } = item as DoorRequirement;
    const when = settings.appliesWhen;
    return status === 'active' && when !== null && when !== 'always' ? [{ condition: when, scope: { kind: 'workflow' }, path: 'settings.appliesWhen' }] : [];
  }
  return [];
}

function collectionOf(edit: DefinitionEdit): { collection: EditCollection; id: string } | null {
  switch (edit.op) {
    case 'add':
      return { collection: edit.collection, id: String((edit.item as unknown as Record<string, unknown>)[ID_FIELD[edit.collection]] ?? '') };
    case 'update':
    case 'move':
      return { collection: edit.collection, id: edit.id };
    case 'setVisibleWhen':
    case 'setRequired':
      return { collection: 'question', id: edit.questionId };
    default:
      return null;
  }
}

/**
 * The server never accepts what it cannot evaluate: the changed entity must have the right shape, and every condition on it
 * must pass the same checks the linter makes (known operators, existing questions, earlier questions only, fitting types).
 * Anything else that is merely incomplete stays for the linter, because a draft may be invalid while it is edited.
 */
export function checkEdited(edit: DefinitionEdit, after: Definition, entity: string): void {
  const target = collectionOf(edit);
  if (!target) return;
  const item = editedItem(after, target.collection, target.id);
  const parsed = ITEM_SCHEMAS[target.collection].safeParse(item);
  if (!parsed.success) throw invalid(`That change to ${describeEntityKey(entity)} is not valid.`, { [entity]: schemaMessages(parsed.error) });
  const ctx = createContext(after, {});
  for (const c of conditionsOf(target.collection, item)) {
    checkCondition(ctx, c.condition as never, c.scope, c.path, { kind: target.collection, id: target.id });
  }
  const errors = ctx.issues.filter((i) => i.severity === 'error');
  if (errors.length > 0) {
    throw invalid(`The condition on ${describeEntityKey(entity)} cannot be used: ${errors[0]?.message ?? ''}`, { [entity]: errors.map((i) => i.message) });
  }
}

function entityChanged(entity: string, rev: EntityRevision, current: number): DomainError {
  return new DomainError('CONFLICT', `${rev.by} changed ${describeEntityKey(entity)} at ${rev.at}, after you opened it. Reload it to see their change, then redo yours.`, {
    entity,
    currentVersion: current,
    fieldErrors: { [entity]: [`Changed by ${rev.by} at ${rev.at}.`] },
  });
}

/** `entity`: 'draft' for a page that knows drafts by their beginning; an older page is told of the item it changed. */
function draftBeganAnew(draft: DefinitionDraft, actor: AuthContext, entity: string): DomainError {
  const what = draft.start?.reason === 'discarded' && draft.start.by !== actor.name ? `${draft.start.by} discarded the draft after you opened it.` : 'The form was loaded again after you opened it.';
  return new DomainError('CONFLICT', `${what} Your change was not saved. Reload the page to see the draft as it is now.`, { entity, currentVersion: draft.revision });
}

/** Applies one edit. 409 only when the same entity changed after `baseRevision`, or the draft itself began anew; a storage race is retried. */
export async function applyDraftEdit(deps: AdminDeps, actor: AuthContext, typeId: string, input: EditRequest): Promise<EditResponse> {
  requireAdmin(actor);
  const entry = await requireType(deps, typeId);
  const entity = entityKeyOf(input.edit);

  for (let attempt = 0; attempt < MAX_RETRIES; attempt += 1) {
    const { draft } = await createDraft(deps, actor, entry);
    if (madeOnAnotherDraft(draft, actor, input)) throw draftBeganAnew(draft, actor, input.draftId === undefined ? entity : 'draft');
    const seen = draft.entityRevs?.[entity];
    if (seen !== undefined && seen.rev > input.baseRevision) throw entityChanged(entity, seen, draft.revision);

    const applied = applyEdit(draft.body, input.edit);
    if (!applied.ok) {
      if (applied.code === 'NOT_FOUND') throw notFound(applied.message);
      throw invalid(applied.message, { [entity]: [applied.message] });
    }
    checkEdited(input.edit, applied.definition, entity);

    const at = deps.clock.now();
    const next: DefinitionDraft = {
      ...draft,
      body: applied.definition,
      dirty: true,
      updatedBy: actor.name,
      updatedAt: at,
      entityRevs: { ...(draft.entityRevs ?? {}), [entity]: { rev: draft.revision + 1, by: actor.name, at } },
    };
    try {
      const saved = await deps.definitionStore.saveDraft(next, draft.revision);
      return { draft: toDraftView(saved), entity, lint: await lintOnServer(deps, typeId, saved.body, saved.revision) };
    } catch (error) {
      if (!(error instanceof ConflictError)) throw error;
    }
  }
  throw new DomainError('CONFLICT', 'The draft is being changed by several people at once. Try again.', { entity: 'definition' });
}

/** Resets the draft to the latest published version. Published versions are never touched. */
export async function discardDraft(deps: AdminDeps, actor: AuthContext, typeId: string): Promise<DiscardResponse> {
  requireAdmin(actor);
  const entry = await requireType(deps, typeId);
  for (let attempt = 0; attempt < MAX_RETRIES; attempt += 1) {
    const draft = await deps.definitionStore.getDraft(typeId);
    if (!draft) return { typeId, draft: null };
    const { definition, basedOnVersion } = await baseDefinition(deps, entry);
    try {
      const saved = await deps.definitionStore.saveDraft(
        { ...draft, body: definition, basedOnVersion, dirty: false, updatedBy: actor.name, updatedAt: deps.clock.now(), entityRevs: {}, start: startOf(deps, actor, 'discarded') },
        draft.revision,
      );
      return { typeId, draft: toDraftView(saved) };
    } catch (error) {
      if (!(error instanceof ConflictError)) throw error;
    }
  }
  throw new DomainError('CONFLICT', 'The draft is being changed by several people at once. Try again.', { entity: 'definition' });
}

async function requireDraft(deps: AdminDeps, typeId: string): Promise<DefinitionDraft> {
  const draft = await deps.definitionStore.getDraft(typeId);
  if (!draft) throw new DomainError('REQUIREMENT_UNMET', 'There is no draft yet. Open one first.', { blockedBy: ['There is no draft yet. Open one first.'] });
  return draft;
}

export async function lintDraft(deps: AdminDeps, actor: AuthContext, typeId: string): Promise<AdminLintResponse> {
  requireAdmin(actor);
  await requireType(deps, typeId);
  const draft = await requireDraft(deps, typeId);
  return lintOnServer(deps, typeId, draft.body, draft.revision);
}

export async function diffDraft(deps: AdminDeps, actor: AuthContext, typeId: string): Promise<DraftDiffResponse> {
  requireAdmin(actor);
  const entry = await requireType(deps, typeId);
  const draft = await requireDraft(deps, typeId);
  const { definition: previous, basedOnVersion } = await baseDefinition(deps, entry);
  return { typeId, revision: draft.revision, comparedTo: basedOnVersion, diff: diffDefinitions(previous, draft.body) };
}

