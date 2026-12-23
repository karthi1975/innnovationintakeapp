export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// The seed runner: bootstraps the definitions, checks the personas, and (only into an empty store)
// runs the scenario files. Safe to run on every start.
import { rebuildIndex } from '../../usecases/retrieval/index.ts';
import { bootstrapDefinitions, frontDoorSeed, type BootstrapResult } from '../../usecases/admin/bootstrap.ts';
import type { HandlerDeps } from '../../http/types.ts';
import type { SeedProfile } from '../config.ts';
import { PERSONAS, type PersonaRecord } from '../personas.ts';
import { frontDoorScenario } from './frontDoor/examples.ts';
import { PAST_REQUESTS, pastRequestsScenario } from './frontDoor/pastRequests.ts';
import type { SeedScenario } from './scenario.ts';
import { ensureSampleDoors } from './sampleDoors.ts';
import { ensureSampleDraft } from './sampleDraft.ts';
import { deactivateSampleSponsor, ensureSampleSponsors } from './sampleSponsors.ts';
import { PATH_SCENARIOS, SCENARIOS } from './scenarios/index.ts';
import { SteppedClock } from './steppedClock.ts';
import { IT_REQUEST_TYPE_ID } from '@intake/shared/definitions/seed/index';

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
  /** Front door only: how many past requests this run added (0 on a store that already held data). */
  pastRequests?: number;
  /** Front door only: how many requests the similar-request index holds after this run (absent when retrieval is not wired). */
  indexed?: number;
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
  /**
   * `classic` (the default, so every existing caller is unchanged) seeds today's types and scenarios. `frontDoor` seeds only the
   * IT request type, the sample sponsors and the nine example requests (ARCH-intelligent-routing §7.5); the `scenarios` argument,
   * the sample set-up and the sample draft are not used under it.
   */
  profile?: SeedProfile;
  /** Front door only: publish the IT request with AI-suggested routing answers as version 1 (LOCAL_ITR_AI=on). Off by default. */
  itrAi?: boolean;
  /** Front door only: publish the IT request with the AI layer of the checks before Send (no suggested answers) as version 1 (LOCAL_ITR_CHECKS_AI=on). Off by default. */
  itrChecksAi?: boolean;
  /** Front door only: publish the IT request with the domain brief on each IT domain's door as version 1 (LOCAL_ITR_BRIEF=on). Off by default; composes with either AI switch. */
  itrBrief?: boolean;
  /** Front door only: publish the IT request with the combined insights for governance as version 1 (LOCAL_ITR_INSIGHTS=on). Off by default; composes with the other switches. */
  itrInsights?: boolean;
  /** Front door only: publish the IT request with the routing-adds task and its criteria as version 1 (LOCAL_ITR_ROUTING_AI=on). Off by default; not with `itrAi`. */
  itrRoutingAi?: boolean;
}

export async function runSeed(deps: HandlerDeps, scenarios: readonly SeedScenario[] = SCENARIOS, options: SeedOptions = {}): Promise<SeedReport> {
  const freshStore = (await deps.definitions.listCatalog()).length === 0;
  checkPersonas(PERSONAS);
  if (options.profile === 'frontDoor') return runFrontDoorSeed(deps, freshStore, options);
  const bootstrap = await bootstrapDefinitions({ definitions: deps.definitions, store: deps.definitionStore });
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

/** The front-door profile: one request type, the approved sample sponsors, and the nine example requests. No deactivated sponsor, no sample draft, no sample set-up. */
async function runFrontDoorSeed(deps: HandlerDeps, freshStore: boolean, options: SeedOptions): Promise<SeedReport> {
  const bootstrap = await bootstrapDefinitions({ definitions: deps.definitions, store: deps.definitionStore }, frontDoorSeed({ ai: options.itrAi === true, checksAi: options.itrChecksAi === true, brief: options.itrBrief === true, insights: options.itrInsights === true, routingAdds: options.itrRoutingAi === true }));
  const ran: string[] = [];
  let pastRequests = 0;
  if (freshStore) {
    // The sponsors have a clock of their own, as in the classic seed, so the examples start at the date they were given.
    await ensureSampleSponsors(deps, new SteppedClock(options.clockStart));
    await frontDoorScenario.run({ deps, clock: new SteppedClock(options.clockStart), personas: PERSONAS });
    ran.push(frontDoorScenario.name);
    // The made-up past requests come last, on a clock one calendar year earlier, so the examples' references (ITR-2026-0001...) do not move.
    await pastRequestsScenario(options.clockStart).run({ deps, clock: new SteppedClock(options.clockStart), personas: PERSONAS });
    pastRequests = PAST_REQUESTS.length;
  }
  // Words-only entries (no embedding call unless the composition root asks for vectors): the queued index jobs may still be running,
  // so the entries are also written here, in one pass, and the result does not depend on the queue. Safe to repeat.
  let indexed: number | undefined;
  if (freshStore && deps.retrieval) {
    const admin = PERSONAS.find((p) => p.id === 'ada-park')!.auth;
    indexed = (await rebuildIndex(deps, admin, IT_REQUEST_TYPE_ID)).indexed;
  }
  return { freshStore, bootstrap, personas: PERSONAS.length, scenarios: ran, sampleDraftCreated: false, sampleSetup: false, pastRequests, ...(indexed !== undefined ? { indexed } : {}) };
}
