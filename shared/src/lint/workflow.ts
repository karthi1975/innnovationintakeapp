import type { Transition } from '../definitions/types.ts';
import { REQUIREMENT_KINDS, TRANSITION_EFFECTS } from '../definitions/registries.ts';
import { checkCondition } from './conditions.ts';
import type { LintContext } from './context.ts';

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function lintWorkflow(ctx: LintContext): void {
  const { def } = ctx;
  const wf = def.workflow;

  const drafts = wf.stages.filter((s) => s.kind === 'draft');
  if (drafts.length !== 1) {
    ctx.report('draft-stage-count', `The workflow has ${drafts.length} draft stages. It needs exactly one, where requests start.`, 'workflow.stages');
  }
  if (!ctx.stageIds.has(wf.initial)) {
    ctx.report('unknown-stage', `The initial stage "${wf.initial}" does not exist.`, 'workflow.initial');
  } else if (wf.stages.find((s) => s.id === wf.initial)?.kind !== 'draft') {
    ctx.report('initial-not-draft', `The initial stage "${wf.initial}" must be the draft stage.`, 'workflow.initial');
  }

  for (const [i, stage] of (wf.routingAddStages ?? []).entries()) {
    if (!ctx.stageIds.has(stage)) ctx.report('unknown-stage', `The stages where a domain may be added to the routing include "${stage}", which does not exist.`, `workflow.routingAddStages[${i}]`);
  }

  wf.stages.forEach((s, i) => {
    const entity = { kind: 'stage', id: s.id };
    if (s.owner !== 'routedDomains' && !ctx.isValidRole(s.owner)) {
      ctx.report('unknown-role', `Stage "${s.label}" is owned by the role "${String(s.owner)}", which does not exist.`, `workflow.stages[${i}].owner`, entity);
    }
    s.editable.forEach((e, j) => {
      if (!ctx.viewIds.has(e.viewId)) ctx.report('unknown-view', `Stage "${s.label}" lets people edit view "${e.viewId}", which does not exist.`, `workflow.stages[${i}].editable[${j}].viewId`, entity);
      for (const r of e.roles) {
        if (!ctx.isValidRole(r)) ctx.report('unknown-role', `Stage "${s.label}" lets the role "${String(r)}" edit, but that role does not exist.`, `workflow.stages[${i}].editable[${j}].roles`, entity);
      }
    });
  });

  wf.transitions.forEach((t, i) => lintTransition(ctx, t, `workflow.transitions[${i}]`));
  lintGraph(ctx);
}

function lintTransition(ctx: LintContext, t: Transition, path: string): void {
  const entity = { kind: 'transition', id: t.id };
  const name = `"${t.label}" (${t.id})`;
  for (const [i, from] of t.from.entries()) {
    if (!ctx.stageIds.has(from)) ctx.report('unknown-stage', `The transition ${name} starts from stage "${from}", which does not exist.`, `${path}.from[${i}]`, entity);
  }
  if (typeof t.to === 'string' && !ctx.stageIds.has(t.to)) {
    ctx.report('unknown-stage', `The transition ${name} goes to stage "${t.to}", which does not exist.`, `${path}.to`, entity);
  }
  for (const r of t.roles) {
    if (!ctx.isValidRole(r)) ctx.report('unknown-role', `The transition ${name} can be used by the role "${String(r)}", which does not exist.`, `${path}.roles`, entity);
  }
  for (const [bi, b] of (t.branches ?? []).entries()) {
    if (!ctx.stageIds.has(b.to)) ctx.report('unknown-stage', `The transition ${name} has a branch to stage "${b.to}", which does not exist.`, `${path}.branches[${bi}].to`, entity);
    b.requires.forEach((req, i) => lintRequirement(ctx, req, name, `${path}.branches[${bi}].requires[${i}]`, entity));
  }
  t.requires.forEach((req, i) => lintRequirement(ctx, req, name, `${path}.requires[${i}]`, entity));
  for (const [i, effect] of (t.effects ?? []).entries()) {
    if (!(TRANSITION_EFFECTS as readonly string[]).includes(effect)) {
      ctx.report('unknown-effect-kind', `The transition ${name} has the effect "${String(effect)}", which the app does not support.`, `${path}.effects[${i}]`, entity);
    }
  }
  if (t.effects?.includes('openDomainReviews') && typeof t.to === 'string') {
    // A branch may lead away from the review stage on purpose (nothing routed), so only `to` and branches that
    // require a routed domain are held to this.
    // When a branch requires at least one routed domain, `to` is the fallback for "no domain routed": no review opens there, so it needs no sign-off.
    const branchRequiresRouted = (t.branches ?? []).some((b) => b.requires.some((r) => 'minRoutedDomains' in r && r.minRoutedDomains >= 1));
    const targets = [
      ...(branchRequiresRouted ? [] : [{ id: t.to, at: `${path}.to` }]),
      ...(t.branches ?? []).flatMap((b, i) => (b.requires.some((r) => 'minRoutedDomains' in r) ? [{ id: b.to, at: `${path}.branches[${i}].to` }] : [])),
    ];
    for (const { id, at } of targets) {
      const target = ctx.def.workflow.stages.find((s) => s.id === id);
      if (target && !target.signOffOpen) {
        ctx.report('review-stage-sign-off', `The transition ${name} opens domain reviews, but its target stage "${target.label}" does not allow sign-off. Turn on sign-off for that stage.`, at, entity);
      }
    }
  }
}

function lintRequirement(ctx: LintContext, req: Transition['requires'][number], name: string, path: string, entity: { kind: string; id: string }): void {
  const keys = isObj(req) ? Object.keys(req) : [];
  const kind = keys[0];
  if (keys.length !== 1 || kind === undefined || !(REQUIREMENT_KINDS as readonly string[]).includes(kind)) {
    ctx.report('unknown-requirement-kind', `The transition ${name} has a requirement the app does not support (${keys.join(', ') || 'empty'}).`, `${path}`, entity);
    return;
  }
  if ('viewComplete' in req && !ctx.viewIds.has(req.viewComplete)) {
    ctx.report('unknown-view', `The transition ${name} requires view "${req.viewComplete}" to be complete, but it does not exist.`, `${path}.viewComplete`, entity);
  }
  if ('condition' in req) checkCondition(ctx, req.condition, { kind: 'workflow' }, `${path}.condition`, entity);
}

function lintGraph(ctx: LintContext): void {
  const { stages, transitions, initial } = ctx.def.workflow;
  const ids = new Set(stages.map((s) => s.id));
  const edges = new Map<string, Set<string>>();
  const add = (a: string, b: string): void => {
    if (!edges.has(a)) edges.set(a, new Set());
    edges.get(a)?.add(b);
  };
  for (const t of transitions) {
    if (typeof t.to !== 'string') continue;
    for (const f of t.from) if (ids.has(f) && ids.has(t.to)) add(f, t.to);
    for (const b of t.branches ?? []) for (const f of t.from) if (ids.has(f) && ids.has(b.to)) add(f, b.to);
  }
  // "back to previous stage": from X it returns to any stage that has a transition into X.
  for (const t of transitions) {
    if (typeof t.to === 'string') continue;
    for (const f of t.from) {
      for (const [a, targets] of [...edges]) if (targets.has(f)) add(f, a);
    }
  }

  if (ids.has(initial)) {
    const reached = new Set<string>([initial]);
    const queue = [initial];
    while (queue.length > 0) {
      const cur = queue.pop() as string;
      for (const n of edges.get(cur) ?? []) if (!reached.has(n)) {
          reached.add(n);
          queue.push(n);
        }
    }
    stages.forEach((s, i) => {
      if (!reached.has(s.id)) {
        ctx.report('stage-unreachable', `Stage "${s.label}" (${s.id}) can never be reached from the initial stage. Add a transition into it or remove it.`, `workflow.stages[${i}]`, { kind: 'stage', id: s.id });
      }
    });
  }

  const canFinish = new Set(stages.filter((s) => s.kind === 'terminal').map((s) => s.id));
  for (let changed = true; changed; ) {
    changed = false;
    for (const [a, targets] of edges) {
      if (!canFinish.has(a) && [...targets].some((n) => canFinish.has(n))) {
        canFinish.add(a);
        changed = true;
      }
    }
  }
  stages.forEach((s, i) => {
    if (s.kind !== 'terminal' && !canFinish.has(s.id)) {
      ctx.report('stage-dead-end', `Stage "${s.label}" (${s.id}) is not a final stage, but no sequence of transitions leads from it to one. Requests would get stuck there.`, `workflow.stages[${i}]`, { kind: 'stage', id: s.id });
    }
  });
}
