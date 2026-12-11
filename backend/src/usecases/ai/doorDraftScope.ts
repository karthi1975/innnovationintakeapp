// Which door and requirement a doorDraft job belongs to, read from the definition (the job carries only its domain).
import type { DoorRequirement } from '@intake/shared/definitions/doors';
import type { AiTaskConfig, Definition } from '@intake/shared/definitions/types';
import { doorDraftConfigFor } from '../../ai/tasks/doorDraft.ts';
import { requirementViewIds } from '../doors/committed.ts';

/** The door's doorDraft config, when it writes into a view this requirement asks. */
export function draftConfigOf(def: Pick<Definition, 'aiTasks'>, r: DoorRequirement): AiTaskConfig | undefined {
  const config = doorDraftConfigFor(def, r.domain);
  return config?.targetViewId !== undefined && requirementViewIds(r).includes(config.targetViewId) ? config : undefined;
}

/** The requirement a door's draft is for: the first of that door that asks the target view. */
export function draftRequirementOf(def: Pick<Definition, 'doorRequirements'>, config: Pick<AiTaskConfig, 'targetViewId' | 'domains'>): DoorRequirement | undefined {
  const domain = config.domains?.[0];
  return (def.doorRequirements ?? []).find((r) => r.domain === domain && config.targetViewId !== undefined && requirementViewIds(r).includes(config.targetViewId));
}
