// Which kinds of AI help exist in code. A definition configures a kind (roles, stages, views); it cannot add one.
import type { AiTaskKind } from '@intake/shared/definitions/types';

/** The kinds this build can run. The others are named in the policy and the API but are not available yet. */
export const IMPLEMENTED_TASKS: readonly AiTaskKind[] = ['prefill', 'doorDraft'];

export const isImplemented = (kind: AiTaskKind): boolean => IMPLEMENTED_TASKS.includes(kind);
