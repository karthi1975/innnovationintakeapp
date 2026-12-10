// Executes the routing examples embedded in a definition (ARCH "Routing examples are part of the definition").
import { computeRouting } from './route.ts';
import type { DomainId } from '../../definitions/types.ts';
import type { ExampleOutcome, RoutingDecision, RoutingDefinitionView } from './types.ts';

const asDecisions = (m: Record<DomainId, boolean> | undefined, why: string): Record<DomainId, RoutingDecision> => {
  const out: Record<DomainId, RoutingDecision> = {};
  for (const [k, routed] of Object.entries(m ?? {})) out[k] = { routed, reason: why };
  return out;
};

const list = (xs: readonly string[]): string => (xs.length ? [...xs].sort().join(', ') : '(none)');

/**
 * Runs every example. `expectRouted` is an exact set of domains whose final result is routed.
 * `expectUndetermined`, when present, is the exact set of computed domains that are undetermined
 * (not overridden); domains awaiting a manual decision are never part of it. When absent it is not checked.
 */
export function runRoutingExamples(def: RoutingDefinitionView): ExampleOutcome[] {
  return def.routing.examples.map((ex): ExampleOutcome => {
    try {
      const res = computeRouting(def, {
        answers: ex.answers,
        manualDecisions: asDecisions(ex.manualDecisions, `example ${ex.id}`),
        overrides: asDecisions(ex.overrides, `example ${ex.id}`),
      });
      const diff: string[] = [];
      const gotRouted = res.routedDomains;
      const missing = ex.expectRouted.filter((d) => !gotRouted.includes(d));
      const extra = gotRouted.filter((d) => !ex.expectRouted.includes(d));
      if (missing.length || extra.length) {
        diff.push(`routed: expected ${list(ex.expectRouted)}; got ${list(gotRouted)}`);
        if (missing.length) diff.push(`  expected but not routed: ${list(missing)}`);
        if (extra.length) diff.push(`  routed but not expected: ${list(extra)}`);
      }
      if (ex.expectUndetermined) {
        const got = res.results
          .filter((r) => r.computed === 'undetermined' && r.final === null)
          .map((r) => r.domain);
        const exp = ex.expectUndetermined;
        if (exp.some((d) => !got.includes(d)) || got.some((d) => !exp.includes(d))) {
          diff.push(`undetermined: expected ${list(exp)}; got ${list(got)}`);
        }
      }
      return { id: ex.id, label: ex.label, passed: diff.length === 0, diff };
    } catch (e) {
      return { id: ex.id, label: ex.label, passed: false, diff: [`threw: ${e instanceof Error ? e.message : String(e)}`] };
    }
  });
}
