// Loading a request and deciding who may do what. Every decision comes from `can()` and the workflow
// engine; nothing here re-implements a rule.
import type { Definition } from '@intake/shared/definitions/types';
import type { ErrorCode } from '@intake/shared/api/common';
import { can } from '@intake/shared/policy/index';
import type { PolicyAction, PolicyContext } from '@intake/shared/policy/index';
import type { WorkflowSubmission } from '@intake/shared/engine/workflow/index';
import type { MisrouteFlagRecord } from '@intake/shared/ports/flags';
import type { AuthContext, SubmissionAggregate } from '@intake/shared/ports/models';
import { DomainError, notFound } from '../../http/domainError.ts';
import type { SubmissionDeps } from './deps.ts';
import { toAggregate, toWorkflowSubmission } from './workflowSubmission.ts';

export interface LoadedSubmission {
  agg: SubmissionAggregate;
  ws: WorkflowSubmission;
  def: Definition;
  /** The stored flags (with their own versions); `ws.misrouteFlags` is the same list as the engine sees it. */
  flags: MisrouteFlagRecord[];
}

export async function definitionFor(deps: Pick<SubmissionDeps, 'definitions'>, agg: Pick<SubmissionAggregate, 'typeId' | 'definitionVersion'>): Promise<Definition> {
  const def = await deps.definitions.getPublished(agg.typeId, agg.definitionVersion);
  // A request always points at a version that exists; anything else is a server fault (500), not the caller's.
  if (!def) throw new Error(`definition ${agg.typeId} v${agg.definitionVersion} is missing`);
  return def;
}

export async function loadSubmission(deps: SubmissionDeps, id: string): Promise<LoadedSubmission> {
  // Misroute flags are separate items (ADR-3); the engine's `noOpenMisrouteFlags` and the submitter projection read them.
  const [agg, flags] = await Promise.all([deps.submissionReader.load(id), deps.submissionReader.listMisrouteFlags(id)]);
  if (!agg) throw notFound('That request was not found.');
  return fromAggregate(deps, agg, flags);
}

export async function fromAggregate(deps: Pick<SubmissionDeps, 'definitions'>, agg: SubmissionAggregate, flags: MisrouteFlagRecord[] = []): Promise<LoadedSubmission> {
  return { agg, ws: toWorkflowSubmission(agg, flags), def: await definitionFor(deps, agg), flags };
}

export { toAggregate };

const OPEN_REFUSALS: readonly ErrorCode[] = ['FORBIDDEN', 'UNAUTHENTICATED', 'WRONG_ROLE'];

/** Maps a refusal from `can()` or the engine to the error the pipeline turns into 403 or 409. */
export function refusal(d: { code: ErrorCode; reasons: string[] }): DomainError {
  const message = d.reasons[0] ?? "You don't have access to do this.";
  return new DomainError(d.code, message, OPEN_REFUSALS.includes(d.code) ? {} : { blockedBy: d.reasons });
}

/** `can()` that throws the mapped error when refused. */
export function authorize(action: PolicyAction, actor: AuthContext, ctx: PolicyContext): void {
  const d = can(action, actor, ctx);
  if (!d.allowed) throw refusal(d);
}

export type Audience = 'submitter' | 'staff';

/**
 * Which view of the record a person who may read it receives. The owner gets the submitter projection;
 * anyone else who passed `can('readSubmission')` is staff. A BA or admin who owns a request is staff.
 */
export function audienceFor(actor: AuthContext, ws: Pick<WorkflowSubmission, 'submitter'>): Audience {
  const owner = ws.submitter.oid === actor.oid;
  const staffRole = actor.roles.includes('ba') || actor.roles.includes('admin');
  return owner && !staffRole ? 'submitter' : 'staff';
}

export function authorizeRead(actor: AuthContext, loaded: LoadedSubmission): Audience {
  // `can('readSubmission')` itself refuses a reviewer whose domains were all removed from the request (a resolved
  // misroute flag), so every caller gets the same answer.
  authorize('readSubmission', actor, { submission: loaded.ws });
  return audienceFor(actor, loaded.ws);
}

/** The stage's label in words, or its id when the definition no longer names it. */
export function stageLabel(def: Pick<Definition, 'workflow'>, stageId: string): string {
  return def.workflow.stages.find((s) => s.id === stageId)?.label ?? stageId;
}
