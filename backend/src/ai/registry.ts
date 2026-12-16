// Which kinds of AI help exist in code. A definition configures a kind (roles, stages, views); it cannot add one.
import type { AiTaskKind } from '@intake/shared/definitions/types';

/** The kinds this build can run. The others are named in the policy and the API but are not available yet. */
export const IMPLEMENTED_TASKS: readonly AiTaskKind[] = ['prefill', 'doorDraft', 'domainScore', 'committeeSummary', 'followUps'];

/** The staff tasks of T23: run from the request's own text by the worker, read and decided on their own routes. */
export const STAFF_TASKS: readonly AiTaskKind[] = ['domainScore', 'committeeSummary', 'followUps'];

export const isStaffTask = (kind: AiTaskKind): boolean => STAFF_TASKS.includes(kind);

export const isImplemented = (kind: AiTaskKind): boolean => IMPLEMENTED_TASKS.includes(kind);

/** Kinds only the system queues (after a transition). Never started through the API, whatever the role (ADR-RA9). */
export const SYSTEM_QUEUED_TASKS: readonly AiTaskKind[] = ['routingAdds'];

export const isSystemQueued = (kind: AiTaskKind): boolean => SYSTEM_QUEUED_TASKS.includes(kind);
