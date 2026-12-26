// "When it applies" of an IT domain requirement gets the checks every other condition gets. A requirement that is switched off holds
// nothing up, so its condition is not judged until someone switches it on.
import { checkCondition } from './conditions.ts';
import type { LintContext } from './context.ts';

export function lintDoorConditions(ctx: LintContext): void {
  (ctx.def.doorRequirements ?? []).forEach((r, i) => {
    const when = r.settings.appliesWhen;
    if (r.status !== 'active' || when === null || when === undefined || when === 'always') return;
    // Read after Send, over every answer and the routing counts, as a step's conditions are.
    checkCondition(ctx, when, { kind: 'workflow' }, `doorRequirements[${i}].settings.appliesWhen`, { kind: 'door requirement', id: r.id });
  });
}
