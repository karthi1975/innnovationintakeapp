/** The one open step of the coordinator page, and when two values are the same step (QA round 5). */
import type { RoutingStep } from '../../components/routing/index.ts';

/** The routing parts' own value, or the foot's key (`step:<id>` or `undo`), or nothing. */
export type OpenStep = { kind: 'none' } | { kind: 'routing'; step: RoutingStep } | { kind: 'foot'; key: string };
export const NONE: OpenStep = { kind: 'none' };

/**
 * Another domain or another way (remove, route to, back to the rule, take back, keep or remove of a flag) is another step. Only a changed
 * choice inside the add step or the settle step is the same step.
 */
export function sameStep(a: OpenStep, b: OpenStep): boolean {
  if (a.kind === 'foot') return b.kind === 'foot' && a.key === b.key;
  if (a.kind !== 'routing' || b.kind !== 'routing') return a.kind === b.kind;
  const x = a.step;
  const y = b.step;
  if (x.kind !== y.kind) return false;
  if (x.kind === 'decide' && y.kind === 'decide') return x.domain === y.domain && x.routed === y.routed;
  if (x.kind === 'clear' && y.kind === 'clear') return x.domain === y.domain;
  if (x.kind === 'flag' && y.kind === 'flag') return x.flagId === y.flagId && x.resolution === y.resolution;
  return true;
}

/** Whether the page offers the step behind a foot key now (`foot:step:<transitionId>` or `foot:undo`): the server allows it. Other keys have their box in the first drawing. */
export const stepOffered =
  (actions: readonly { transitionId: string; allowed: boolean }[], undoAvailable: boolean) =>
  (key: string): boolean =>
    key === 'foot:undo' ? undoAvailable : key.startsWith('foot:step:') && actions.some((a) => a.allowed && a.transitionId === key.slice('foot:step:'.length));
