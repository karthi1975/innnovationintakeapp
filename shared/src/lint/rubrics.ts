import { AI_TASK_KINDS, RUBRIC_STATUSES } from '../definitions/registries.ts';
import type { LintContext } from './context.ts';

export function lintRubricsAndAiTasks(ctx: LintContext): void {
  ctx.def.rubrics.forEach((r, i) => {
    const path = `rubrics[${i}]`;
    const entity = { kind: 'rubric', id: r.id };
    if (!(RUBRIC_STATUSES as readonly string[]).includes(r.status)) {
      ctx.report('rubric-status', `Rubric "${r.id}" has the status "${String(r.status)}". It must be "sample" or "approved".`, `${path}.status`, entity);
    } else if (r.status === 'sample' && ctx.opts.deployed) {
      ctx.report('sample-rubric', `Rubric "${r.id}" is a sample. It is labelled as such and will not run in this deployed stage until it is approved.`, `${path}.status`, entity);
    }
    if (r.domain !== 'overall' && !ctx.domainIds.has(r.domain)) {
      ctx.report('unknown-domain', `Rubric "${r.id}" is for domain "${r.domain}", which does not exist.`, `${path}.domain`, entity);
    }
    const seen = new Set<string>();
    r.criteria.forEach((c, j) => {
      if (seen.has(c.id)) ctx.report('duplicate-id', `Rubric "${r.id}" has two criteria with the id "${c.id}".`, `${path}.criteria[${j}].id`, entity);
      seen.add(c.id);
      c.evidenceQuestionIds.forEach((q, k) => {
        if (!ctx.questions.has(q)) ctx.report('unknown-question', `Criterion "${c.label}" in rubric "${r.id}" uses question "${q}" as evidence, but it does not exist.`, `${path}.criteria[${j}].evidenceQuestionIds[${k}]`, entity);
      });
    });
    const total = r.criteria.reduce((sum, c) => sum + c.weight, 0);
    if (Math.abs(total - 1) > 1e-6) {
      ctx.report('rubric-weights', `The criterion weights in rubric "${r.id}" add up to ${Number(total.toFixed(6))}, not 1.`, `${path}.criteria`, entity);
    }
  });

  ctx.def.aiTasks.forEach((t, i) => {
    const path = `aiTasks[${i}]`;
    const entity = { kind: 'AI task', id: String(t.kind) };
    if (!(AI_TASK_KINDS as readonly string[]).includes(t.kind)) {
      ctx.report('unknown-ai-task-kind', `The AI task "${String(t.kind)}" is not one the app implements.`, `${path}.kind`, entity);
    }
    for (const r of t.roles) if (!ctx.isValidRole(r)) ctx.report('unknown-role', `The AI task "${t.kind}" is for the role "${String(r)}", which does not exist.`, `${path}.roles`, entity);
    for (const s of t.stages) if (!ctx.stageIds.has(s)) ctx.report('unknown-stage', `The AI task "${t.kind}" runs in stage "${s}", which does not exist.`, `${path}.stages`, entity);
    for (const v of [...t.sourceViewIds, ...(t.targetViewId ? [t.targetViewId] : [])]) {
      if (!ctx.viewIds.has(v)) ctx.report('unknown-view', `The AI task "${t.kind}" uses view "${v}", which does not exist.`, path, entity);
    }
    if (t.rubricId !== undefined && !ctx.rubricIds.has(t.rubricId)) {
      ctx.report('unknown-rubric', `The AI task "${t.kind}" uses rubric "${t.rubricId}", which does not exist.`, `${path}.rubricId`, entity);
    }
  });
}
