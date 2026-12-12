// POST /api/submissions/{id}/doors/requirements/{rid}/issue and the snapshot reads (ARCH-door-requirements section 4.2, ADR-D6).
// The server rebuilds the document with the same pure function the browser previews with, over committed values only,
// and stores it as an immutable snapshot written only if that sequence number does not exist yet.
import type { DocumentSnapshotView, IssueDocumentRequest, IssueDocumentResponse, SnapshotListResponse, SnapshotResponse } from '@intake/shared/api/doors';
import { buildDocumentModel, documentSourceHash, type DocumentSnapshot } from '@intake/shared/engine/doors/index';
import type { AuthContext } from '@intake/shared/ports/models';
import { DomainError, notFound } from '../../http/domainError.ts';
import { submitterSeesOf } from '@intake/shared/policy/index';
import { audienceFor, authorize } from '../submissions/access.ts';
import type { DoorDeps } from './deps.ts';
import { baseEvent, guardRequirement, withRetry, wrongKind } from './gate.ts';
import { buildScope, findRequirement, loadDoorScope, policyRequirementFor } from './scope.ts';
import { requirementView, snapshotSummary } from './view.ts';

const toView = (s: DocumentSnapshot): DocumentSnapshotView => ({ ...snapshotSummary(s), model: s.model });

export async function issueDocument(deps: DoorDeps, actor: AuthContext, id: string, requirementId: string, input: IssueDocumentRequest): Promise<IssueDocumentResponse> {
  return withRetry(deps, id, async (scope) => {
    const r = guardRequirement(scope, actor, requirementId, 'issueDocument');
    if (r.kind !== 'producedDocument') throw wrongKind('This requirement is not a document the app produces.');
    const latest = scope.state.snapshots.find((s) => s.requirementId === r.id)?.seq ?? 0;
    if (input.expectedSeq !== latest) {
      throw new DomainError('CONFLICT', 'A newer version was issued while you were looking. Reload and check it before issuing again.', { currentVersion: latest, entity: 'submission' });
    }
    const committed = scope.options.committed ?? {};
    const extras = scope.options.extras ?? {};
    const model = buildDocumentModel(scope.def, committed, extras, r.template);
    const snapshot: DocumentSnapshot = {
      requirementId: r.id,
      seq: latest + 1,
      model,
      sourceHash: documentSourceHash(scope.def, committed, extras, r.template),
      definitionVersion: scope.ws.definitionVersion,
      issuedBy: { oid: actor.oid, name: actor.name },
      issuedAt: deps.clock.now(),
    };
    // Ids and counts only: the document's text is in the snapshot, never in the history.
    const event = baseEvent(deps, actor, scope, 'door.documentIssued', r, { at: snapshot.issuedAt, detail: { requirementId: r.id, seq: snapshot.seq, missingSectionIds: model.missingSectionIds } });
    await deps.doors.putSnapshot(scope.agg, snapshot, [event]);
    const fresh = await buildScope(deps, scope, { ...scope.state, snapshots: [...scope.state.snapshots.filter((s) => s.requirementId !== r.id), snapshot] });
    // The owner may issue a document they are responsible for, but reads its content only under `statusAndContent`.
    const reads = audienceFor(actor, scope.ws) !== 'submitter' || submitterSeesOf(r) === 'statusAndContent';
    return { requirement: requirementView(fresh, actor, r), snapshot: reads ? toView(snapshot) : { seq: snapshot.seq, issuedAt: snapshot.issuedAt } };
  });
}

async function readableRequirement(deps: DoorDeps, actor: AuthContext, id: string, requirementId: string) {
  const scope = await loadDoorScope(deps, id);
  authorize('readDoors', actor, { submission: scope.ws });
  const r = findRequirement(scope, requirementId);
  authorize('readDoorSnapshots', actor, { def: scope.def, submission: scope.ws, requirement: policyRequirementFor(scope, r) });
  if (r.kind !== 'producedDocument') throw notFound('That requirement does not issue documents.');
  return r;
}

export async function listSnapshots(deps: DoorDeps, actor: AuthContext, id: string, requirementId: string): Promise<SnapshotListResponse> {
  const r = await readableRequirement(deps, actor, id, requirementId);
  return { items: (await deps.doors.listSnapshots(id, r.id)).map(snapshotSummary) };
}

export async function getSnapshot(deps: DoorDeps, actor: AuthContext, id: string, requirementId: string, seq: number): Promise<SnapshotResponse> {
  const r = await readableRequirement(deps, actor, id, requirementId);
  const s = await deps.doors.getSnapshot(id, r.id, seq);
  if (!s) throw notFound('That version was not issued.');
  return { snapshot: toView(s) };
}
