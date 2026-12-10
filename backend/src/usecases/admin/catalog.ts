// Request types in the admin catalog (D-30): list, create, update. The code (reference prefix) is fixed after the type's
// first request (D-50).
import type { AdminTypeSummary, AdminTypesResponse, CreateTypeRequest, UpdateTypeRequest } from '@intake/shared/api/admin';
import { ConflictError } from '@intake/shared/ports/errors';
import type { AuthContext, CatalogEntry } from '@intake/shared/ports/models';
import { DomainError } from '../../http/domainError.ts';
import type { AdminDeps } from './deps.ts';
import { requireAdmin, requireType } from './shared.ts';

async function summarize(deps: AdminDeps, entry: CatalogEntry): Promise<AdminTypeSummary> {
  const draft = await deps.definitionStore.getDraft(entry.id);
  return {
    id: entry.id,
    label: entry.label,
    description: entry.description,
    referencePrefix: entry.referencePrefix,
    order: entry.order,
    publishedVersion: entry.publishedVersion,
    version: entry.version,
    ...(entry.firstRequestAt !== undefined ? { firstRequestAt: entry.firstRequestAt } : {}),
    codeLocked: entry.firstRequestAt !== undefined,
    hasUnpublishedChanges: draft?.dirty === true,
  };
}

export async function listAdminTypes(deps: AdminDeps, actor: AuthContext): Promise<AdminTypesResponse> {
  requireAdmin(actor);
  const catalog = await deps.definitions.listCatalog();
  return { items: await Promise.all(catalog.map((e) => summarize(deps, e))) };
}

/** Two types sharing a code would collide on request references (INN-2026-0001), so a code names one type. */
async function assertCodeFree(deps: AdminDeps, code: string, ownId?: string): Promise<void> {
  const taken = (await deps.definitions.listCatalog()).find((e) => e.id !== ownId && e.referencePrefix.toUpperCase() === code);
  if (taken) throw new DomainError('CONFLICT', `The code ${code} is already used by "${taken.label}". Choose another code.`, { entity: 'catalog', fieldErrors: { referencePrefix: ['This code is already used by another request type.'] } });
}

export async function createType(deps: AdminDeps, actor: AuthContext, input: CreateTypeRequest): Promise<AdminTypeSummary> {
  requireAdmin(actor);
  if (await deps.definitions.getCatalogEntry(input.id)) {
    throw new DomainError('CONFLICT', `A request type with the id "${input.id}" already exists.`, { entity: 'catalog', fieldErrors: { id: ['This id is already used.'] } });
  }
  const code = input.referencePrefix.toUpperCase();
  await assertCodeFree(deps, code);
  const catalog = await deps.definitions.listCatalog();
  const order = input.order ?? Math.max(0, ...catalog.map((e) => e.order)) + 1;
  try {
    const stored = await deps.definitionStore.putCatalogEntry(
      { id: input.id, label: input.label, description: input.description, referencePrefix: code, order, publishedVersion: null, version: 1 },
      null,
    );
    return await summarize(deps, stored);
  } catch (error) {
    if (error instanceof ConflictError) throw new DomainError('CONFLICT', `A request type with the id "${input.id}" already exists.`, { entity: 'catalog' });
    throw error;
  }
}

export async function updateType(deps: AdminDeps, actor: AuthContext, typeId: string, input: UpdateTypeRequest): Promise<AdminTypeSummary> {
  requireAdmin(actor);
  const entry = await requireType(deps, typeId);
  if (entry.version !== input.expectedVersion) {
    throw new DomainError('CONFLICT', 'This request type was changed by someone else. Reload and try again.', { entity: 'catalog', currentVersion: entry.version });
  }
  const code = input.referencePrefix?.toUpperCase();
  if (code !== undefined && code !== entry.referencePrefix) {
    if (entry.firstRequestAt !== undefined) {
      throw new DomainError('CONFLICT', `The code ${entry.referencePrefix} is fixed because requests of this type have already been submitted.`, {
        entity: 'catalog',
        currentVersion: entry.version,
        fieldErrors: { referencePrefix: ['This code cannot change after the first request.'] },
      });
    }
    await assertCodeFree(deps, code, typeId);
  }
  const next: CatalogEntry = {
    ...entry,
    label: input.label ?? entry.label,
    description: input.description ?? entry.description,
    referencePrefix: code ?? entry.referencePrefix,
    order: input.order ?? entry.order,
  };
  try {
    return await summarize(deps, await deps.definitionStore.putCatalogEntry(next, input.expectedVersion));
  } catch (error) {
    if (error instanceof ConflictError) throw new DomainError('CONFLICT', 'This request type was changed by someone else. Reload and try again.', { entity: 'catalog' });
    throw error;
  }
}
