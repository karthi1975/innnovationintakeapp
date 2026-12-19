// The automatic add of IT domains by the AI (D-78 to D-81, ARCH ai-routing-adds 4.2, 5.1, ADR-RA2, RA3, RA10, RA11).
// Add only: nothing here removes a domain or changes an answer. NOT reachable from any HTTP route and NOT through `can()` for a person:
// it passes its own gate (below). Only the routing-adds worker calls it. It does not call the model, queue a job or run one.
import type { DomainId } from '@intake/shared/definitions/types';
import type { AiDecisionProvenance, RoutingDecision } from '@intake/shared/engine/routing/index';
import type { WorkflowSubmission } from '@intake/shared/engine/workflow/index';
import type { AiJobStore } from '@intake/shared/ports/ai';
import { ConflictError } from '@intake/shared/ports/errors';
import type { HistoryEvent } from '@intake/shared/ports/models';
import { DomainError, invalid } from '../../http/domainError.ts';
import { loadSubmission } from '../submissions/access.ts';
import type { WorkspaceDeps } from './deps.ts';
import { closeKeptChecksAnsweredBy } from './keptChecks.ts';
import { aiBlockedOf, applyDomainAdds, type DomainAdd } from './routingChange.ts';
import { currentRouting, readConfirmation } from './routingState.ts';

/** The one actor this write accepts. The worker builds it; it never comes from a token (the HTTP edge refuses `system:` oids). */
export const SYSTEM_AI_ACTOR = { oid: 'system:ai', name: 'AI assistant' } as const;
const TASK = 'routingAdds' as const;
/** The fixed reason on every AI decision; the three-part reason is on `ai`. */
export const AI_ADD_REASON = 'Added automatically by AI.';

export interface AiRoutingAdd {
  /** One criterion's domains (several = a fixed rule that routes them together). All share this provenance. */
  domains: DomainId[];
  ai: AiDecisionProvenance;
}

export interface AiRoutingAddsInput {
  jobId: string;
  /** The request version the plan was made on. A different version writes nothing (`conflict`). */
  expectedVersion: number;
  adds: AiRoutingAdd[];
}

export type AiAddDropReason = 'alreadyRouted' | 'blocked' | 'duplicate';

export type AiRoutingAddsResult =
  /** One commit was made. `alsoRouted`: domains the engine routed by count (Project Management). */
  | { status: 'applied'; version: number; added: DomainId[]; alsoRouted: DomainId[]; opensReview: boolean; closedKeptChecks: string[]; dropped: { domain: DomainId; reason: AiAddDropReason }[] }
  /** Nothing was written and nothing is wrong: the request is no longer in a stage the task serves, the job already applied, or no domain was left to add. */
  | { status: 'skipped'; reason: 'stageChanged' | 'alreadyApplied' | 'nothingToAdd'; dropped: { domain: DomainId; reason: AiAddDropReason }[] }
  /** The request changed since the plan was made. Nothing was written; reload, re-verify and re-plan from the same reply. */
  | { status: 'conflict'; currentVersion: number | undefined };

const refuse = (why: string): DomainError => new DomainError('FORBIDDEN', why);

/** The job does not hold the lock (it expired or a newer job took it). Still a FORBIDDEN refusal; the job runner ends such a job as superseded, never as failed. */
export class LockNotHeldError extends DomainError {
  constructor() {
    super('FORBIDDEN', 'The AI routing job does not hold the lock for this request.');
    this.name = 'LockNotHeldError';
  }
}
const epochSeconds = (iso: string): number => Math.floor(Date.parse(iso) / 1000);

/**
 * Applies the AI's adds in one commit through the shared add writer. The gate (any failure throws, nothing is written):
 * the actor is the system actor, the definition configures a `routingAdds` task, and a job of that kind for this request is `running`
 * and holds the lock (the lock's stored owner is this job's id). A stage outside the task's `stages` writes nothing and is reported as `skipped` (`stageChanged`).
 *
 * Per ADR-RA11 a stage with sign-off open opens the added domain's review, refreshes the requester's routing list and recounts Project
 * Management exactly as a person's add; in triage only the overrides are written. A domain already routed, or on the blocked list,
 * is left out. A matching open kept check is closed in the same commit.
 */
export async function applyAiRoutingAdds(
  deps: WorkspaceDeps & { aiJobs: AiJobStore },
  actor: { oid: string; name: string },
  id: string,
  input: AiRoutingAddsInput,
): Promise<AiRoutingAddsResult> {
  if (actor.oid !== SYSTEM_AI_ACTOR.oid) throw refuse('Only the AI routing job may add IT domains this way.');
  const loaded = await loadSubmission(deps, id);
  const { ws, def } = loaded;
  const task = def.aiTasks.find((t) => t.kind === TASK);
  if (!task) throw refuse('This request type does not use the AI routing add.');
  const job = await deps.aiJobs.getJob(id, input.jobId);
  if (!job || job.task !== TASK || job.submissionId !== id || job.status !== 'running') throw refuse('No running AI routing job for this request.');
  // THIS job must hold the lock (not just somebody): the owner is read, never probed.
  if ((await deps.aiJobs.lockOwner(id, TASK, undefined, epochSeconds(deps.clock.now()))) !== input.jobId) throw new LockNotHeldError();
  if (input.adds.some((a) => a.ai.jobId !== input.jobId)) throw invalid('An AI add names another job.', { adds: ['Every add must carry the running job id.'] });

  if (!task.stages.includes(ws.stage)) return { status: 'skipped', reason: 'stageChanged', dropped: [] };
  // Repeat apply: a decision already carries this job's id.
  if (Object.values(ws.overrides ?? {}).some((d) => d?.ai?.jobId === input.jobId) || Object.values(ws.manualDecisions ?? {}).some((d) => d?.ai?.jobId === input.jobId)) return { status: 'skipped', reason: 'alreadyApplied', dropped: [] };
  if (ws.version !== input.expectedVersion) return { status: 'conflict', currentVersion: ws.version };

  // Plan, against the request as it is now: add only domains that are not routed and not blocked.
  const routed = currentRouting(def, ws);
  const blocked = aiBlockedOf(ws);
  const dropped: { domain: DomainId; reason: AiAddDropReason }[] = [];
  const chosen = new Map<DomainId, AiDecisionProvenance>();
  for (const add of input.adds) {
    for (const domain of add.domains) {
      const rule = def.routing.rules.find((r) => r.domain === domain);
      if (!rule || rule.mode !== 'computed' || rule.pass === 2) throw invalid('That domain cannot be added by AI.', { domains: [`${domain} is not decided by a first-pass rule.`] });
      if (chosen.has(domain)) dropped.push({ domain, reason: 'duplicate' });
      else if (blocked.includes(domain)) dropped.push({ domain, reason: 'blocked' });
      else if (routed.results.find((r) => r.domain === domain)?.final === true) dropped.push({ domain, reason: 'alreadyRouted' });
      else chosen.set(domain, add.ai);
    }
  }
  if (chosen.size === 0) return { status: 'skipped', reason: 'nothingToAdd', dropped };

  const now = deps.clock.now();
  const adds: DomainAdd[] = [...chosen].map(([domain, ai]) => {
    const decision: RoutingDecision = { routed: true, reason: AI_ADD_REASON, by: actor.name, at: now, source: 'ai', ai };
    return {
      domain,
      decision,
      // Visible to the requester as "a domain was added" only: no text, no reason. The quotes and the AI sentence stay on the decision.
      event: ({ opensReview, alsoRouted }): HistoryEvent => ({
        id: deps.ids.ulid(),
        submissionId: ws.id,
        typeId: ws.typeId,
        at: now,
        actor: { oid: actor.oid, name: actor.name },
        action: 'routing.aiAdded',
        domain,
        visibility: 'all',
        detail: { jobId: ai.jobId, criterionId: ai.criterionId, confidence: ai.confidence, evidenceCount: ai.evidence.length, opensReview, ...(alsoRouted.length > 0 ? { alsoRouted } : {}) },
      }),
    };
  });
  // A routing the coordinator confirmed stays confirmed by them; the AI never confirms.
  const confirmed = readConfirmation(ws);
  const confirmedBy = confirmed ? { by: confirmed.by, at: confirmed.at } : { by: { oid: actor.oid, name: actor.name }, at: now };
  const closedKeptChecks: string[] = [];
  try {
    const applied = await applyDomainAdds(deps, loaded, now, adds, confirmedBy, (next) => {
      const closing = closeKeptChecksAnsweredBy(def, ws, next, [...chosen.keys()], now);
      if (!closing) return { ws: next, events: [] };
      closedKeptChecks.push(...closing.closed.map((c) => c.questionId));
      const withKept: WorkflowSubmission = { ...next, routing: { ...next.routing!, checkKept: closing.checkKept } };
      const events = closing.closed.map(
        (c): HistoryEvent => ({ id: deps.ids.ulid(), submissionId: ws.id, typeId: ws.typeId, at: now, actor: { oid: actor.oid, name: actor.name }, action: 'keptCheckClosedByAi', visibility: 'staff', detail: { questionId: c.questionId, domain: c.domain } }),
      );
      return { ws: withKept, events };
    });
    return { status: 'applied', version: applied.version, added: [...chosen.keys()], alsoRouted: applied.alsoRouted, opensReview: applied.opensReview, closedKeptChecks, dropped };
  } catch (error) {
    if (error instanceof ConflictError) return { status: 'conflict', currentVersion: error.currentVersion };
    throw error;
  }
}
