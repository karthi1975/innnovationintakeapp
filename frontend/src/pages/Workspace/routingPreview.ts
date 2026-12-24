/**
 * routingPreview: before an add is sent, who joins by the rule as well (Project Management at two or more other domains). The page holds the
 * routing definition, the answers and the stored decisions, so it runs the same engine the server runs, with the chosen domains as if added.
 */
import type { RoutingDomainRow } from '@intake/shared/api/workspace';
import type { AnswerValue } from '@intake/shared/definitions/types';
import { computeRouting } from '@intake/shared/engine/routing/index';
import type { RoutingDecision, RoutingDefinitionView } from '@intake/shared/engine/routing/index';

export function joinsWith(def: RoutingDefinitionView, answers: Readonly<Record<string, AnswerValue | undefined>>, rows: readonly RoutingDomainRow[], chosen: readonly string[]): string[] {
  const overrides: Record<string, RoutingDecision> = {};
  const manualDecisions: Record<string, RoutingDecision> = {};
  for (const r of rows) {
    if (r.override) overrides[r.domain] = r.override as RoutingDecision;
    if (r.manualDecision) manualDecisions[r.domain] = r.manualDecision as RoutingDecision;
  }
  const before = computeRouting(def, { answers, overrides, manualDecisions });
  const add = { routed: true, reason: 'added' } satisfies RoutingDecision;
  const o2 = { ...overrides };
  const m2 = { ...manualDecisions };
  for (const d of chosen) {
    if (rows.find((r) => r.domain === d)?.mode === 'manual') m2[d] = add;
    else o2[d] = add;
  }
  const after = computeRouting(def, { answers, overrides: o2, manualDecisions: m2 });
  const was = new Set(before.routedDomains);
  return after.results.filter((r) => r.final === true && !was.has(r.domain) && !chosen.includes(r.domain)).map((r) => r.domainLabel);
}
