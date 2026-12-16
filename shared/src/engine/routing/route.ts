// Two-pass routing engine (ARCH "Routing (Innovation seed)", ADR-2). Pure and total.
import type { ComputedDomainRouting, DomainRouting, FactId, Literal } from '../../definitions/types.ts';
import { explain, UNKNOWN, type ConditionContext } from '../condition/evaluate.ts';
import { describeLeaves, heldClauses, refLabel } from './reasons.ts';
import type {
  DomainRoutingResult,
  RoutingDecision,
  RoutingDefinitionView,
  RoutingInput,
  RoutingResult,
} from './types.ts';

const DEFAULT_FACT: FactId = 'routing.otherDomainsRouted';

const pending = (r: DomainRoutingResult): boolean => r.final === null;

function decisionText(d: RoutingDecision, kind: 'override' | 'decision', who: string, routed: boolean): string {
  const verb = routed ? 'route to' : 'not route to';
  if (d.source === 'ai') return `Added automatically by AI (${verb} ${who}).`;
  const head = kind === 'override' ? 'Changed by hand by the intake coordinator' : 'Decided by hand by the intake coordinator';
  return `${head} (${verb} ${who}): ${d.reason}`;
}

function applyDecisions(r: DomainRoutingResult, input: RoutingInput): void {
  const own = (o: RoutingInput['overrides'], k: string): RoutingDecision | undefined =>
    o && Object.hasOwn(o, k) ? o[k] : undefined;
  const manual = r.mode === 'manual' ? own(input.manualDecisions, r.domain) : undefined;
  const override = own(input.overrides, r.domain);
  if (manual) r.manualDecision = manual;
  if (override) r.override = override;
  if (override) {
    r.final = override.routed;
    r.finalReason = decisionText(override, 'override', r.domainLabel, override.routed);
  } else if (manual) {
    r.final = manual.routed;
    r.finalReason = decisionText(manual, 'decision', r.domainLabel, manual.routed);
  } else {
    r.final = r.computed === 'routed' ? true : r.computed === 'notRouted' ? false : null;
    r.finalReason = r.reason;
  }
}

function evaluateComputed(
  rule: ComputedDomainRouting,
  base: DomainRoutingResult,
  ctx: ConditionContext,
  labels: ReadonlyMap<string, string>,
  pendingLabels: readonly string[],
  optionLabels: ReadonlyMap<string, ReadonlyMap<string, string>>,
  plain: boolean,
): void {
  const e = explain(rule.when, ctx);
  base.trace = e.leaves;
  const evidence = describeLeaves(
    e.result === UNKNOWN ? e.leaves.filter((l) => l.result === UNKNOWN) : e.leaves,
    labels,
    optionLabels,
    plain ? { domainLabel: base.domainLabel } : undefined,
  );
  if (e.result === UNKNOWN) {
    const missing = new Set<string>();
    for (const leaf of e.leaves) {
      if (leaf.result !== UNKNOWN) continue;
      const ref = leaf.ref as { fact?: unknown } | undefined;
      if (typeof ref?.fact === 'string') for (const p of pendingLabels) missing.add(`Routing of ${p}`);
      else {
        const name = refLabel(leaf, labels);
        if (name !== undefined) missing.add(name);
      }
    }
    base.computed = 'undetermined';
    base.missingFacts = [...missing];
    base.reason = `Cannot decide yet for ${base.domainLabel}: waiting on ${base.missingFacts.join(', ') || 'more answers'}.`;
    return;
  }
  base.computed = e.result ? 'routed' : 'notRouted';
  // Where the requester's answers route the request, a routed reason names only the conditions that held, each with its question and answer.
  const held = e.result && plain ? heldClauses(e.leaves, labels, optionLabels, base.domainLabel) : '';
  if (held !== '') {
    base.reason = held;
    return;
  }
  const text = e.result ? rule.reason : rule.reasonNotRouted;
  base.reason = evidence ? `${text} (${evidence})` : text;
}

function factCount(results: readonly DomainRoutingResult[]): { count: number; known: boolean } {
  const others = results.filter((r) => r.pass === 1);
  const routed = others.filter((r) => r.final === true).length;
  const open = others.filter(pending).length;
  return { count: routed, known: routed >= 2 || routed + open < 2 };
}

/** Compute routing for one submission. Never throws for any answers. */
export function computeRouting(def: RoutingDefinitionView, input: RoutingInput): RoutingResult {
  const labels = new Map<string, string>();
  const optionLabels = new Map<string, ReadonlyMap<string, string>>();
  for (const q of def.questions) {
    labels.set(q.id, q.label);
    if (q.options) optionLabels.set(q.id, new Map(q.options.map((o) => [o.id, o.label])));
  }
  const domainLabels = new Map(def.domains.map((d) => [d.id, d.label]));
  const rules: readonly DomainRouting[] = def.routing.rules;
  const ctx: ConditionContext = { answers: input.answers };
  const plain = def.workflow?.routingConfirmation === 'none';

  const make = (rule: DomainRouting): DomainRoutingResult => ({
    domain: rule.domain,
    domainLabel: domainLabels.get(rule.domain) ?? rule.domain,
    mode: rule.mode,
    pass: rule.pass,
    computed: 'undetermined',
    reason: '',
    trace: [],
    missingFacts: [],
    factLabels: [],
    final: null,
    finalReason: '',
  });

  const results: DomainRoutingResult[] = rules.map(make);
  const byRule = rules.map((rule, i) => ({ rule, r: results[i] as DomainRoutingResult }));

  // Pass 1: computed rules, and manual domains awaiting a decision.
  for (const { rule, r } of byRule) {
    if (rule.pass !== 1) continue;
    if (rule.mode === 'manual') {
      const facts = rule.factIds.map((id) => labels.get(id) ?? id);
      r.factLabels = facts;
      r.notice = rule.notice;
      r.computed = 'awaitingDecision';
      r.reason = `${rule.notice} Facts to consider: ${facts.join('; ')}.`;
    } else evaluateComputed(rule, r, ctx, labels, [], optionLabels, plain);
    applyDecisions(r, input);
  }

  // Derived facts (counted after overrides and manual decisions).
  const facts: Record<string, number> = {};
  const { count, known } = factCount(results);
  const factIds = def.routing.derivedFacts.length > 0 ? def.routing.derivedFacts.map((f) => f.id) : [DEFAULT_FACT];
  if (known) for (const id of factIds) facts[id] = count;
  const pendingLabels = results.filter((r) => r.pass === 1 && pending(r)).map((r) => r.domainLabel);

  // Pass 2.
  const ctx2: ConditionContext = { answers: input.answers, facts: facts as Record<string, Literal> };
  for (const { rule, r } of byRule) {
    if (rule.pass !== 2) continue;
    if (rule.mode === 'computed') evaluateComputed(rule, r, ctx2, labels, pendingLabels, optionLabels, plain);
    applyDecisions(r, input);
  }

  const pendingDomains = results.filter(pending).map((r) => r.domain);
  return {
    results,
    facts,
    routedDomains: results.filter((r) => r.final === true).map((r) => r.domain),
    pendingDomains,
    routingDetermined: pendingDomains.length === 0,
  };
}
