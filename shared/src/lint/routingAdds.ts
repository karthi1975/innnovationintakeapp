// Routing-adds rules (ARCH-ai-routing-adds 3.1, ADR-RA9, ADR-RA12): criteria are definition data; the task that uses them is configured data.
import { collectRefs } from '../engine/condition/index.ts';
import type { ComputedDomainRouting } from '../definitions/types.ts';
import type { LintContext } from './context.ts';

export const CRITERION_TEXT_MAX = 240;
export const CRITERION_SHORT_MAX = 90;
export const ROUTING_ADDS_MAX_ITEMS = 3;
export const EVIDENCE_TERMS_MAX = 40;

export function lintRoutingAdds(ctx: LintContext): void {
  const { def } = ctx;
  const pass1 = new Map<string, ComputedDomainRouting>();
  for (const r of def.routing.rules) if (r.mode === 'computed' && r.pass === 1 && !pass1.has(r.domain)) pass1.set(r.domain, r);

  const criteria = def.routing.criteria ?? [];
  const seen = new Set<string>();
  criteria.forEach((c, i) => {
    const path = `routing.criteria[${i}]`;
    const entity = { kind: 'routing criterion', id: c.id };
    if (seen.has(c.id)) ctx.report('duplicate-id', `Two routing criteria share the id "${c.id}".`, `${path}.id`, entity);
    seen.add(c.id);

    if (c.domains.length === 0) {
      ctx.report('routing-adds-criteria', `The routing criterion "${c.id}" names no domain, so it routes nothing.`, `${path}.domains`, entity);
    }
    const seenDomains = new Set<string>();
    c.domains.forEach((d, j) => {
      const dpath = `${path}.domains[${j}]`;
      if (seenDomains.has(d)) ctx.report('routing-adds-criteria', `The routing criterion "${c.id}" names domain "${d}" more than once.`, dpath, entity);
      seenDomains.add(d);
      if (!ctx.domainIds.has(d)) ctx.report('unknown-domain', `The routing criterion "${c.id}" names domain "${d}", which does not exist.`, dpath, entity);
      else if (!pass1.has(d)) {
        ctx.report('routing-adds-criteria', `The routing criterion "${c.id}" names domain "${d}", which is not routed by a first-pass computed rule. A criterion may only route such a domain.`, dpath, entity);
      }
    });

    if (c.text.length < 1 || c.text.length > CRITERION_TEXT_MAX) {
      ctx.report('routing-adds-criteria', `The routing criterion "${c.id}" has ${c.text.length} characters of text. It needs 1 to ${CRITERION_TEXT_MAX}.`, `${path}.text`, entity);
    }

    const hasTask = def.aiTasks.some((t) => t.kind === 'routingAdds');
    if (c.short === undefined ? hasTask : c.short.trim().length < 1 || c.short.length > CRITERION_SHORT_MAX) {
      const said = c.short === undefined ? 'has no short form' : `has a short form of ${c.short.length} characters`;
      ctx.report('routing-adds-criteria', `The routing criterion "${c.id}" ${said}. People read it as "why that routes here": it needs 1 to ${CRITERION_SHORT_MAX} characters.`, `${path}.short`, entity);
    }

    const read = new Set<string>();
    for (const d of c.domains) {
      const rule = pass1.get(d);
      if (rule) for (const ref of collectRefs(rule.when)) if ('answer' in ref) read.add(ref.answer);
    }
    c.questionIds.forEach((id, j) => {
      const qpath = `${path}.questionIds[${j}]`;
      if (!ctx.questions.has(id)) ctx.report('unknown-question', `The routing criterion "${c.id}" stands for question "${id}", which does not exist.`, qpath, entity);
      else if (!read.has(id)) {
        ctx.report('routing-adds-criteria', `The routing criterion "${c.id}" stands for ${ctx.describeQuestion(id)}, but the routing rule of none of its domains reads that question.`, qpath, entity);
      }
    });
  });

  // Prerequisites: known ids, no self-reference, no cycle.
  const byId = new Map(criteria.map((c) => [c.id, c]));
  criteria.forEach((c, i) => {
    const entity = { kind: 'routing criterion', id: c.id };
    (c.requires ?? []).forEach((r, j) => {
      const rpath = `routing.criteria[${i}].requires[${j}]`;
      if (r === c.id) ctx.report('routing-adds-criteria', `The routing criterion "${c.id}" requires itself.`, rpath, entity);
      else if (!byId.has(r)) ctx.report('routing-adds-criteria', `The routing criterion "${c.id}" requires "${r}", which is not a routing criterion.`, rpath, entity);
    });
    // A cycle through other criteria (a self-reference is reported above).
    const stack: string[] = [...(c.requires ?? [])].filter((r) => r !== c.id);
    const visited = new Set<string>();
    while (stack.length > 0) {
      const next = stack.pop() as string;
      if (next === c.id) {
        ctx.report('routing-adds-criteria', `The routing criterion "${c.id}" requires itself through other criteria. Prerequisites must not form a cycle.`, `routing.criteria[${i}].requires`, entity);
        break;
      }
      if (visited.has(next)) continue;
      visited.add(next);
      stack.push(...(byId.get(next)?.requires ?? []));
    }
  });

  // Evidence terms: only meaningful on a criterion another criterion requires.
  const required = new Set(criteria.flatMap((c) => c.requires ?? []));
  criteria.forEach((c, i) => {
    if (c.evidenceTerms === undefined) return;
    const entity = { kind: 'routing criterion', id: c.id };
    const path = `routing.criteria[${i}].evidenceTerms`;
    if (c.evidenceTerms.length === 0 || c.evidenceTerms.length > EVIDENCE_TERMS_MAX) {
      ctx.report('routing-adds-evidence-terms', `The routing criterion "${c.id}" has ${c.evidenceTerms.length} evidence terms. It needs 1 to ${EVIDENCE_TERMS_MAX}, or none.`, path, entity);
    }
    const seenTerms = new Set<string>();
    c.evidenceTerms.forEach((t, j) => {
      const tpath = `${path}[${j}]`;
      if (typeof t !== 'string' || t.trim() === '') ctx.report('routing-adds-evidence-terms', `The routing criterion "${c.id}" has an empty evidence term.`, tpath, entity);
      else if (t !== t.trim().toLowerCase()) ctx.report('routing-adds-evidence-terms', `The evidence term "${t}" of routing criterion "${c.id}" must be lower case with no spaces around it.`, tpath, entity);
      else if (seenTerms.has(t)) ctx.report('routing-adds-evidence-terms', `The evidence term "${t}" of routing criterion "${c.id}" is repeated.`, tpath, entity);
      seenTerms.add(t);
    });
    if (!required.has(c.id)) {
      ctx.report('routing-adds-evidence-unused', `The routing criterion "${c.id}" has evidence terms, but no other criterion requires it, so they are never read.`, path, entity);
    }
  });

  // Own evidence terms and their counter terms: the same shape as evidence terms; counter terms only mean something with own evidence terms.
  criteria.forEach((c, i) => {
    const entity = { kind: 'routing criterion', id: c.id };
    for (const field of ['ownEvidenceTerms', 'ownCounterTerms'] as const) {
      const list = c[field];
      if (list === undefined) continue;
      const path = `routing.criteria[${i}].${field}`;
      if (list.length === 0 || list.length > EVIDENCE_TERMS_MAX) {
        ctx.report('routing-adds-evidence-terms', `The routing criterion "${c.id}" has ${list.length} terms in ${field}. It needs 1 to ${EVIDENCE_TERMS_MAX}, or none.`, path, entity);
      }
      const seenTerms = new Set<string>();
      list.forEach((t, j) => {
        const tpath = `${path}[${j}]`;
        if (typeof t !== 'string' || t.trim() === '') ctx.report('routing-adds-evidence-terms', `The routing criterion "${c.id}" has an empty term in ${field}.`, tpath, entity);
        else if (t !== t.trim().toLowerCase()) ctx.report('routing-adds-evidence-terms', `The term "${t}" in ${field} of routing criterion "${c.id}" must be lower case with no spaces around it.`, tpath, entity);
        else if (seenTerms.has(t)) ctx.report('routing-adds-evidence-terms', `The term "${t}" in ${field} of routing criterion "${c.id}" is repeated.`, tpath, entity);
        seenTerms.add(t);
      });
    }
    if (c.ownCounterTerms !== undefined && c.ownEvidenceTerms === undefined) {
      ctx.report('routing-adds-evidence-terms', `The routing criterion "${c.id}" has ownCounterTerms but no ownEvidenceTerms, so they are never read.`, `routing.criteria[${i}].ownCounterTerms`, entity);
    }
  });

  const transitionIds = new Set(def.workflow.transitions.map((t) => t.id));
  const covered = new Set(criteria.flatMap((c) => c.domains));
  def.aiTasks.forEach((t, i) => {
    if (t.kind !== 'routingAdds') return;
    const path = `aiTasks[${i}]`;
    const entity = { kind: 'AI task', id: 'routingAdds' };
    if (t.roles.length > 0) ctx.report('routing-adds-task', 'The routing-adds task runs by itself after a transition. Nobody may hold it: remove the roles.', `${path}.roles`, entity);
    if (!t.runAfter || t.runAfter.length === 0) ctx.report('routing-adds-task', 'The routing-adds task needs at least one transition to run after.', `${path}.runAfter`, entity);
    (t.runAfter ?? []).forEach((id, j) => {
      if (!transitionIds.has(id)) ctx.report('routing-adds-task', `The routing-adds task runs after transition "${id}", which does not exist.`, `${path}.runAfter[${j}]`, entity);
    });
    if (t.stages.length === 0) ctx.report('routing-adds-task', 'The routing-adds task needs at least one stage to run in.', `${path}.stages`, entity);
    if (t.maxItems === undefined || !Number.isInteger(t.maxItems) || t.maxItems < 1 || t.maxItems > ROUTING_ADDS_MAX_ITEMS) {
      ctx.report('routing-adds-task', `The routing-adds task may add 1 to ${ROUTING_ADDS_MAX_ITEMS} domains. Its limit is ${String(t.maxItems)}.`, `${path}.maxItems`, entity);
    }
    if (t.retrieval) ctx.report('routing-adds-task', 'The routing-adds task must not draw on past requests. Remove the retrieval.', `${path}.retrieval`, entity);
    for (const d of pass1.keys()) {
      if (!covered.has(d)) ctx.report('routing-adds-task', `Domain "${d}" is routed by a first-pass computed rule but no routing criterion covers it.`, `routing.criteria`, entity);
    }
  });
}
