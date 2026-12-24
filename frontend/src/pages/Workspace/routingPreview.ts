/**
 * routingPreview: before a change to the routing is sent, who else joins or leaves by the rule (Project Management is routed when two or more
 * other domains are, and goes when fewer are). The page holds the routing definition, the answers and the stored decisions, so it runs the
 * same engine the server runs, with the change made as if it were stored.
 */
import type { RoutingDomainRow } from '@intake/shared/api/workspace';
import type { AnswerValue } from '@intake/shared/definitions/types';
import { computeRouting } from '@intake/shared/engine/routing/index';
import type { RoutingDecision, RoutingDefinitionView } from '@intake/shared/engine/routing/index';
import type { RoutingChange, RoutingEffect } from '../../components/routing/routingEffect.ts';

type Decisions = Record<string, RoutingDecision>;

export function changeEffect(def: RoutingDefinitionView, answers: Readonly<Record<string, AnswerValue | undefined>>, rows: readonly RoutingDomainRow[], change: RoutingChange): RoutingEffect {
  const overrides: Decisions = {};
  const manualDecisions: Decisions = {};
  for (const r of rows) {
    if (r.override) overrides[r.domain] = r.override as RoutingDecision;
    if (r.manualDecision) manualDecisions[r.domain] = r.manualDecision as RoutingDecision;
  }
  const routedNow = (o: Decisions, m: Decisions): Set<string> =>
    new Set(
      computeRouting(def, { answers, overrides: o, manualDecisions: m })
        .results.filter((r) => r.final === true)
        .map((r) => r.domain),
    );
  const before = routedNow(overrides, manualDecisions);
  const o2: Decisions = { ...overrides };
  const m2: Decisions = { ...manualDecisions };
  const modeOf = (d: string) => rows.find((r) => r.domain === d)?.mode;
  const put = (d: string, routed: boolean): void => {
    const decision = { routed, reason: 'preview' } satisfies RoutingDecision;
    if (modeOf(d) === 'manual') m2[d] = decision;
    else o2[d] = decision;
  };
  for (const d of change.add ?? []) put(d, true);
  for (const d of change.remove ?? []) put(d, false);
  for (const d of change.clear ?? []) {
    delete o2[d];
    delete m2[d];
  }
  const after = routedNow(o2, m2);
  const named = new Set([...(change.add ?? []), ...(change.remove ?? []), ...(change.clear ?? [])]);
  const label = (d: string): string => def.domains.find((x) => x.id === d)?.label ?? rows.find((r) => r.domain === d)?.label ?? d;
  return {
    joins: [...after].filter((d) => !before.has(d) && !named.has(d)).map(label),
    leaves: [...before].filter((d) => !after.has(d) && !named.has(d)).map(label),
  };
}

/** Who joins by the rule when these domains are added. */
export const joinsWith = (def: RoutingDefinitionView, answers: Readonly<Record<string, AnswerValue | undefined>>, rows: readonly RoutingDomainRow[], chosen: readonly string[]): string[] => [
  ...changeEffect(def, answers, rows, { add: chosen }).joins,
];
