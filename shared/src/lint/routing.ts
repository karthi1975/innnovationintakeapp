import type { DomainRouting } from '../definitions/types.ts';
import { checkCondition } from './conditions.ts';
import type { LintContext } from './context.ts';

export function lintRouting(ctx: LintContext): void {
  const { def } = ctx;
  const byDomain = new Map<string, DomainRouting[]>();
  def.routing.rules.forEach((rule, i) => {
    const path = `routing.rules[${i}]`;
    const entity = { kind: 'routing rule', id: rule.domain };
    if (!ctx.domainIds.has(rule.domain)) {
      ctx.report('unknown-domain', `A routing rule is for domain "${rule.domain}", which does not exist.`, `${path}.domain`, entity);
    }
    byDomain.set(rule.domain, [...(byDomain.get(rule.domain) ?? []), rule]);
    if (rule.mode === 'computed') {
      checkCondition(ctx, rule.when, { kind: 'routing', pass: rule.pass }, `${path}.when`, entity);
    } else if (rule.mode === 'manual') {
      rule.factIds.forEach((id, j) => {
        if (!ctx.questions.has(id)) {
          ctx.report('unknown-question', `The manual routing rule for "${rule.domain}" lists the fact question "${id}", which does not exist.`, `${path}.factIds[${j}]`, entity);
        }
      });
    }
  });

  def.domains.forEach((d, i) => {
    const rules = byDomain.get(d.id) ?? [];
    const entity = { kind: 'domain', id: d.id };
    const modes = new Set(rules.map((r) => r.mode));
    if (modes.has('manual') && modes.has('computed')) {
      ctx.report('manual-domain-computed-rule', `Domain "${d.label}" (${d.id}) has both a manual and a computed routing rule. A manual domain is decided by a person, so remove the computed rule (or make the domain computed).`, `domains[${i}]`, entity);
    } else if (rules.length !== 1) {
      ctx.report(
        'domain-rule-count',
        rules.length === 0
          ? `Domain "${d.label}" (${d.id}) has no routing rule. Every domain needs exactly one.`
          : `Domain "${d.label}" (${d.id}) has ${rules.length} routing rules. Every domain needs exactly one.`,
        `domains[${i}]`,
        entity,
      );
    }
  });

  def.routing.examples.forEach((ex, i) => {
    const path = `routing.examples[${i}]`;
    const entity = { kind: 'routing example', id: ex.id };
    for (const id of Object.keys(ex.answers)) {
      if (!ctx.questions.has(id)) ctx.report('unknown-question', `Routing example "${ex.label}" answers question "${id}", which does not exist.`, `${path}.answers.${id}`, entity);
    }
    const domains = [...ex.expectRouted, ...(ex.expectUndetermined ?? []), ...Object.keys(ex.manualDecisions ?? {}), ...Object.keys(ex.overrides ?? {})];
    for (const d of new Set(domains)) {
      if (!ctx.domainIds.has(d)) ctx.report('unknown-domain', `Routing example "${ex.label}" mentions domain "${d}", which does not exist.`, path, entity);
    }
  });
}

/** Runs the injected example runner; its failures become lint errors. */
export function lintRoutingExamples(ctx: LintContext): void {
  const run = ctx.opts.runRoutingExamples;
  if (!run || ctx.def.routing.examples.length === 0) return;
  const labels = new Map(ctx.def.routing.examples.map((e) => [e.id, e.label] as const));
  const indexOf = new Map(ctx.def.routing.examples.map((e, i) => [e.id, i] as const));
  try {
    for (const f of run(ctx.def, ctx.def.routing.examples)) {
      const i = indexOf.get(f.exampleId);
      ctx.report('routing-example-failed', `Routing example "${labels.get(f.exampleId) ?? f.exampleId}" fails: ${f.message}`, i === undefined ? 'routing.examples' : `routing.examples[${i}]`, { kind: 'routing example', id: f.exampleId });
    }
  } catch (e) {
    ctx.report('routing-example-failed', `The routing examples could not be run: ${e instanceof Error ? e.message : String(e)}`, 'routing.examples');
  }
}
