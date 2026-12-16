// Which domains the routingAdds AI may add (ARCH-ai-routing-adds 3.2). Pure; the caller supplies what is routed and blocked.
import type { DomainCriterion, DomainId, RoutingDefinition } from '../../definitions/types.ts';

export interface CandidateContext {
  /** Domains the request is routed to now (the effective result, overrides included). */
  routed: readonly DomainId[];
  /** `ws.extra.aiRoutingBlocked`: domains a person took off, which AI must never add again. */
  blocked: readonly DomainId[];
}

/** A criterion that goes into the prompt, with only those of its domains that are candidates now. */
export interface CandidateCriterion {
  criterion: DomainCriterion;
  domains: DomainId[];
}

/**
 * Candidate domains, in rule order: pass-1 computed domains that have a criterion, are not routed and not blocked.
 * Pass-2 (derived by count) and manual domains are never candidates, even if a criterion names them.
 */
export function candidateDomains(routing: RoutingDefinition, ctx: CandidateContext): DomainId[] {
  const covered = new Set((routing.criteria ?? []).flatMap((c) => c.domains));
  const routed = new Set(ctx.routed);
  const blocked = new Set(ctx.blocked);
  const out: DomainId[] = [];
  for (const rule of routing.rules) {
    if (rule.mode !== 'computed' || rule.pass !== 1) continue;
    if (!covered.has(rule.domain) || routed.has(rule.domain) || blocked.has(rule.domain)) continue;
    if (!out.includes(rule.domain)) out.push(rule.domain);
  }
  return out;
}

/** Criteria with at least one candidate domain, in definition order, each narrowed to its candidate domains. */
export function candidateCriteria(routing: RoutingDefinition, candidates: readonly DomainId[]): CandidateCriterion[] {
  const set = new Set(candidates);
  const out: CandidateCriterion[] = [];
  for (const criterion of routing.criteria ?? []) {
    const domains = criterion.domains.filter((d) => set.has(d));
    if (domains.length > 0) out.push({ criterion, domains });
  }
  return out;
}

/** No candidate, no call. */
export function needsAiCall(routing: RoutingDefinition, ctx: CandidateContext): boolean {
  return candidateCriteria(routing, candidateDomains(routing, ctx)).length > 0;
}
