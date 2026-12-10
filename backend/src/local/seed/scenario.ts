export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

import type { HandlerDeps } from '../../http/types.ts';
import type { PersonaRecord } from '../personas.ts';
import type { SteppedClock } from './steppedClock.ts';

/** What a scenario may use: the same deps the API uses, a stepped clock, and the personas. */
export interface SeedContext {
  deps: HandlerDeps;
  clock: SteppedClock;
  personas: readonly PersonaRecord[];
}

/** One file per scenario under `scenarios/`; later tasks add sample submissions by driving the real use-cases as personas. */
export interface SeedScenario {
  name: string;
  run(ctx: SeedContext): Promise<void>;
}
