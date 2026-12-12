// Import an instrument-library item into a type's draft (ARCH-door-requirements ADR-D11, D13). It is one change of the draft,
// like an ordinary edit: the same checks per edit, the same entity revisions, the same lint in the response. It only adds
// inactive, undecided things; it never activates or publishes anything.
import type { ImportLibraryRequest, ImportLibraryResponse } from '@intake/shared/api/admin';
import { applyEdit, entityKeyOf, type DefinitionEdit } from '@intake/shared/definitions/edits';
import { getLibraryItem, libraryClosure, type LibraryItem } from '@intake/shared/definitions/library/index';
import type { Definition, Question } from '@intake/shared/definitions/types';
import { ConflictError } from '@intake/shared/ports/errors';
import type { AuthContext, DefinitionDraft } from '@intake/shared/ports/models';
import { DomainError, invalid, notFound } from '../../http/domainError.ts';
import type { AdminDeps } from './deps.ts';
import { createDraft, checkEdited } from './draft.ts';
import { lintOnServer, requireAdmin, requireType, toDraftView } from './shared.ts';

const MAX_RETRIES = 12;

const addedKey = (edit: DefinitionEdit): string | null => (edit.op === 'add' ? entityKeyOf(edit) : null);

function exists(def: Definition, key: string): boolean {
  const [collection, id] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
  switch (collection) {
    case 'section': return def.sections.some((x) => x.id === id);
    case 'question': return def.questions.some((x) => x.id === id);
    case 'view': return def.views.some((x) => x.id === id);
    case 'doorRequirement': return (def.doorRequirements ?? []).some((x) => x.id === id);
    case 'documentKind': return (def.documentKinds ?? []).some((x) => x.id === id);
    case 'doorProfile': return (def.doorProfiles ?? []).some((x) => x.domain === id);
    case 'domain': return def.domains.some((x) => x.id === id);
    case 'rubric': return def.rubrics.some((x) => x.id === id);
    case 'aiTask': return def.aiTasks.some((x) => x.kind === id);
    default: return false;
  }
}

/** An item is in the draft when any entity it adds is already there (every item adds at least one thing of its own). */
const isPresent = (def: Definition, item: LibraryItem): boolean => item.edits.some((e) => { const k = addedKey(e); return k !== null && exists(def, k); });

/** The edits of the target item for a view: request questions listed in the view, no view of its own, no door requirement. */
function viewEdits(item: LibraryItem, viewId: string): DefinitionEdit[] | null {
  const itemView = item.edits.find((e) => e.op === 'add' && e.collection === 'view');
  if (!itemView || itemView.op !== 'add' || itemView.collection !== 'view') return null;
  const out: DefinitionEdit[] = [];
  for (const e of item.edits) {
    if (e.op === 'add' && (e.collection === 'view' || e.collection === 'doorRequirement')) continue;
    out.push(e);
  }
  return [...out, ...itemView.item.questionIds.map((questionId): DefinitionEdit => ({ op: 'viewAddQuestion', viewId, questionId }))];
}

const asRequest = (e: DefinitionEdit): DefinitionEdit => {
  if (e.op === 'add' && e.collection === 'question') {
    const q: Question = { ...e.item, scope: 'request' };
    return { ...e, item: q };
  }
  return e;
};

export async function importLibraryItem(deps: AdminDeps, actor: AuthContext, typeId: string, input: ImportLibraryRequest): Promise<ImportLibraryResponse> {
  requireAdmin(actor);
  const entry = await requireType(deps, typeId);
  const item = getLibraryItem(input.itemId);
  const closure = libraryClosure(input.itemId);
  if (!item || !closure) throw notFound(`There is no library item "${input.itemId}".`);
  const viewTarget = input.target.kind === 'view' ? input.target : null;
  if (viewTarget && !viewEdits(item, viewTarget.viewId)) throw invalid(`"${item.label}" has no questions to list in a view. Import it as an IT domain requirement.`);

  for (let attempt = 0; attempt < MAX_RETRIES; attempt += 1) {
    const { draft } = await createDraft(deps, actor, entry);
    if (viewTarget && !draft.body.views.some((v) => v.id === viewTarget.viewId)) throw notFound(`There is no view "${viewTarget.viewId}" in this draft.`);
    if (isPresent(draft.body, item)) throw new DomainError('DUPLICATE', `"${item.label}" is already in this draft.`);

    const importedItemIds: string[] = [];
    const alreadyPresentItemIds: string[] = [];
    const edits: DefinitionEdit[] = [];
    for (const c of closure) {
      if (c.id === item.id) {
        importedItemIds.push(c.id);
        edits.push(...(viewTarget ? (viewEdits(c, viewTarget.viewId) ?? []).map(asRequest) : c.edits));
      } else if (isPresent(draft.body, c)) {
        alreadyPresentItemIds.push(c.id);
      } else {
        importedItemIds.push(c.id);
        // What an item of the view's own needs is asked in the same place, so a view import carries it as request questions too.
        edits.push(...(viewTarget ? c.edits.filter((e) => !(e.op === 'add' && (e.collection === 'view' || e.collection === 'doorRequirement'))).map(asRequest) : c.edits));
      }
    }

    const at = deps.clock.now();
    const revision = draft.revision + 1;
    let body = draft.body;
    const entityRevs = { ...(draft.entityRevs ?? {}) };
    const entities: string[] = [];
    for (const edit of edits) {
      const applied = applyEdit(body, edit);
      if (!applied.ok) {
        if (applied.code === 'DUPLICATE') throw new DomainError('DUPLICATE', applied.message);
        if (applied.code === 'NOT_FOUND') throw notFound(applied.message);
        throw invalid(applied.message);
      }
      checkEdited(edit, applied.definition, applied.entity);
      body = applied.definition;
      if (!entities.includes(applied.entity)) entities.push(applied.entity);
      entityRevs[applied.entity] = { rev: revision, by: actor.name, at };
    }
    const next: DefinitionDraft = { ...draft, body, dirty: true, updatedBy: actor.name, updatedAt: at, entityRevs };
    try {
      const saved = await deps.definitionStore.saveDraft(next, draft.revision);
      return { draft: toDraftView(saved), importedItemIds, alreadyPresentItemIds, entities, lint: await lintOnServer(deps, typeId, saved.body, saved.revision) };
    } catch (error) {
      if (!(error instanceof ConflictError)) throw error;
    }
  }
  throw new DomainError('CONFLICT', 'The draft is being changed by several people at once. Try again.', { entity: 'definition' });
}

