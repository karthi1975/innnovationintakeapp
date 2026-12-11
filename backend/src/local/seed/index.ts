export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// The seed runner: bootstraps the definitions, checks the personas, and (only into an empty store)
// runs the scenario files. Safe to run on every start.
import { bootstrapDefinitions, type BootstrapResult } from '../../usecases/admin/bootstrap.ts';
import type { HandlerDeps } from '../../http/types.ts';
import { PERSONAS, type PersonaRecord } from '../personas.ts';
import type { SeedScenario } from './scenario.ts';
import { ensureSampleDraft } from './sampleDraft.ts';
import { SCENARIOS } from './scenarios/index.ts';
import { SteppedClock } from './steppedClock.ts';

export interface SeedReport {
  /** True when the catalog was empty on entry, so scenarios ran. */
  freshStore: boolean;
  bootstrap: BootstrapResult;
  personas: number;
  scenarios: string[];
  /** True when this run opened the sample Innovation draft (T15). */
  sampleDraftCreated: boolean;
}

/** Persona ids and oids must be unique, or two people would share a record. */
export function checkPersonas(personas: readonly PersonaRecord[]): void {
  const ids = new Set<string>();
  const oids = new Set<string>();
  for (const p of personas) {
    if (ids.has(p.id) || oids.has(p.auth.oid)) throw new Error(`duplicate persona ${p.id}`);
    ids.add(p.id);
    oids.add(p.auth.oid);
  }
}

export interface SeedOptions {
  /** When the first seeded record is dated. Without it the stepped clock keeps its fixed start (tests stay deterministic). */
  clockStart?: string;
}

export async function runSeed(deps: HandlerDeps, scenarios: readonly SeedScenario[] = SCENARIOS, options: SeedOptions = {}): Promise<SeedReport> {
  const freshStore = (await deps.definitions.listCatalog()).length === 0;
  const bootstrap = await bootstrapDefinitions({ definitions: deps.definitions, store: deps.definitionStore });
  checkPersonas(PERSONAS);
  const ran: string[] = [];
  if (freshStore) {
    const ctx = { deps, clock: new SteppedClock(options.clockStart), personas: PERSONAS };
    for (const scenario of scenarios) {
      await scenario.run(ctx);
      ran.push(scenario.name);
    }
  }
  const sampleDraftCreated = await ensureSampleDraft(deps);
  return { freshStore, bootstrap, personas: PERSONAS.length, scenarios: ran, sampleDraftCreated };
}
