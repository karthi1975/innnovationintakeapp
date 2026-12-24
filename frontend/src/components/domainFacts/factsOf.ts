// Facts for the box behind an IT domain's name, built from what the coordinator page already holds. Pure; nothing here is written by AI.
import type { DomainState, RoutingDomainRow } from '@intake/shared/api/workspace';
import type { DomainDeciders } from '@intake/shared/engine/routing/index';
import type { StaffDomainFacts, StaffWhy } from './AppDomainFacts.tsx';

/** The stored decision of a row: the coordinator's hand decision (manual domain) or override (computed domain). */
export const decisionOf = (r: RoutingDomainRow) => (r.mode === 'manual' ? r.manualDecision : r.override);

/** Why a routed row is there: its rule's deciding answers, or the stored reason of a person, or the stored quote of an AI add. */
export function whyOf(row: RoutingDomainRow, decider: DomainDeciders | undefined): StaffWhy | undefined {
  const d = decisionOf(row);
  if (d !== undefined && d.routed) {
    if (d.source === 'ai') return { by: 'ai', quote: d.ai?.evidence[0]?.quote, reading: d.ai?.inference };
    return { by: 'person', person: d.by, at: d.at, reason: d.reason };
  }
  if (decider?.by === 'rule') return { by: 'rule', answers: decider.answers, ...(decider.byCount === undefined ? {} : { byCount: decider.byCount }) };
  return undefined;
}

/**
 * The staff facts of one routed row. `state` is the server's (after sending); before that the row is "not sent yet". An open flag
 * is a mark on top of the state.
 */
export function staffFactsOf(row: RoutingDomainRow, decider: DomainDeciders | undefined, state: DomainState | undefined, flaggedBy?: string): StaffDomainFacts {
  const why = whyOf(row, decider);
  return {
    audience: 'staff',
    label: row.label,
    ...(why === undefined ? {} : { why }),
    state: state ?? { domain: row.domain, label: row.label, state: 'waiting', since: new Date(0).toISOString() },
    ...(state === undefined ? { notSent: true as const } : {}),
    ...(flaggedBy === undefined ? {} : { flaggedBy }),
  };
}
