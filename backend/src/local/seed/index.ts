export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// The seed runner: bootstraps the definitions, checks the personas, and (only into an empty store)
// runs the scenario files. Safe to run on every start.
import { bootstrapDefinitions, type BootstrapResult } from '../../usecases/admin/bootstrap.ts';
import type { HandlerDeps } from '../../http/types.ts';
import { PERSONAS, type PersonaRecord } from '../personas.ts';
import type { SeedScenario } from './scenario.ts';
import { ensureSampleDoors } from './sampleDoors.ts';
import { ensureSampleDraft } from './sampleDraft.ts';
import { deactivateSampleSponsor, ensureSampleSponsors } from './sampleSponsors.ts';
import { PATH_SCENARIOS, SCENARIOS } from './scenarios/index.ts';
import { SteppedClock } from './steppedClock.ts';

export interface SeedReport {
  /** True when the catalog was empty on entry, so scenarios ran. */
  freshStore: boolean;
  bootstrap: BootstrapResult;
  personas: number;
  scenarios: string[];
  /** True when this run opened the sample Innovation draft (T15). */
  sampleDraftCreated: boolean;
  /** True when this run published the sample IT-domain set-up as a new Innovation version (L05). */
  sampleSetup: boolean;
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
  /** Publish the labelled SAMPLE set-up of IT-domain requirements (local run only, into an empty store). Off by default, so existing callers are unchanged. */
  sampleSetup?: boolean;
}

export async function runSeed(deps: HandlerDeps, scenarios: readonly SeedScenario[] = SCENARIOS, options: SeedOptions = {}): Promise<SeedReport> {
  const freshStore = (await deps.definitions.listCatalog()).length === 0;
  const bootstrap = await bootstrapDefinitions({ definitions: deps.definitions, store: deps.definitionStore });
  checkPersonas(PERSONAS);
  const ran: string[] = [];
  let sampleSetup = false;
  if (freshStore) {
    const ctx = { deps, clock: new SteppedClock(options.clockStart), personas: PERSONAS };
    // The sample sponsors come first: every seeded request names one, and the server refuses a sponsor that is not on the list.
    // They are dated on a clock of their own, so the scenarios still start at the date they were given.
    const sponsorClock = new SteppedClock(options.clockStart);
    const createdSponsors = await ensureSampleSponsors(deps, sponsorClock);
    for (const scenario of scenarios) {
      await scenario.run(ctx);
      ran.push(scenario.name);
    }
    // After today's scenarios, whose requests stay on version 1, so the sample draft below opens from the new version.
    if (options.sampleSetup === true) {
      sampleSetup = await ensureSampleDoors(deps);
      // The path requests need the switched-on door requirements, so they come after the set-up (ARCH-local-mock 2.5).
      if (sampleSetup) {
        for (const scenario of PATH_SCENARIOS) {
          await scenario.run(ctx);
          ran.push(scenario.name);
        }
      }
    }
    // The last step before the sample draft: one sponsor leaves the list, so requests filed while it was approved show what that looks like.
    if (createdSponsors) {
      const at = [ctx.clock.now(), sponsorClock.now()].sort().pop()!; // never earlier than the sponsor was added
      await deactivateSampleSponsor(deps, { now: () => at });
    }
  }
  const sampleDraftCreated = await ensureSampleDraft(deps, { onCleanDraft: sampleSetup });
  return { freshStore, bootstrap, personas: PERSONAS.length, scenarios: ran, sampleDraftCreated, sampleSetup };
}
