// Requirements the workflow definition cannot express yet but the ARCH asks for: opening domain review needs a
// routing the BA confirmed against the answers as they stand. Used by the transition use-case and by the list of
// steps shown to the BA, so the button and the server say the same thing.
import type { Definition, Transition } from '@intake/shared/definitions/types';
import type { WorkflowSubmission } from '@intake/shared/engine/workflow/index';
import { confirmationState } from './routingState.ts';

/** Plain-language reasons the step is blocked beyond the engine's own requirements; empty when it is not. */
export function extraBlockReasons(def: Pick<Definition, 'questions' | 'domains' | 'routing'> & { workflow?: Pick<Definition['workflow'], 'routingConfirmation'> }, ws: WorkflowSubmission, t: Pick<Transition, 'effects'>): string[] {
  if (def.workflow?.routingConfirmation === 'none') return [];
  if (t.effects?.includes('openDomainReviews')) return confirmationState(def, ws).reasons;
  return [];
}
