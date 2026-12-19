export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// Start-up data steps of the hosted test site (ARCH-hosted-test §6): create the table, seed sample data when the table is empty, and the
// developer-only reset by `HOSTED_RESET_STAMP`. The marker item is written last, so a reset that fails half-way runs again on the next start.
import type { HandlerDeps } from '../../http/types.ts';
import type { ItemKey, ItemTable } from '../../adapters/table/ItemTable.ts';
import type { SeedProfile } from '../config.ts';
import { runSeed, type SeedReport } from '../seed/index.ts';
import { seedClockStart } from '../seed/steppedClock.ts';
import type { AiSwitches } from './config.ts';

/** Where the last applied reset stamp is kept: in the table, so losing the app disk never triggers a reset by itself. */
export const RESET_MARKER_KEY: ItemKey = { pk: 'HOSTED#META', sk: 'RESET_STAMP' };

export interface PrepareOptions {
  table: ItemTable;
  deps: HandlerDeps;
  /** Creates the table when it is missing. */
  ensureTable: () => Promise<unknown>;
  /** Deletes the table. */
  dropTable: () => Promise<void>;
  /** Empties the folder of uploaded files. */
  clearBlobs: () => void;
  seedProfile: SeedProfile;
  /** The switches that take effect (all off without an AI key). */
  itr: AiSwitches;
  resetStamp?: string;
  /** ISO now. */
  now: () => string;
  say: (line: string) => void;
  /** Test seam; default `runSeed`. */
  seed?: (deps: HandlerDeps, options: Parameters<typeof runSeed>[2]) => Promise<SeedReport>;
}

export interface PrepareResult {
  reset: boolean;
  report: SeedReport;
}

/** Table, optional reset, then seeding (which adds data only to an empty store). */
export async function prepareHostedData(options: PrepareOptions): Promise<PrepareResult> {
  const { table, deps, say } = options;
  const seed = options.seed ?? ((d, o) => runSeed(d, undefined, o));
  const seedOptions = {
    clockStart: seedClockStart(options.now()),
    sampleSetup: options.seedProfile === 'classic',
    profile: options.seedProfile,
    itrAi: options.itr.ai,
    itrChecksAi: options.itr.checksAi,
    itrBrief: options.itr.brief,
    itrInsights: options.itr.insights,
    itrRoutingAi: options.itr.routingAi,
  };

  await options.ensureTable();
  const marker = await table.get(RESET_MARKER_KEY, { consistent: true });
  const wantsReset = options.resetStamp !== undefined && marker?.['stamp'] !== options.resetStamp;
  if (wantsReset) {
    say('HOSTED_RESET_STAMP changed: resetting the table and the uploaded files.');
    await options.dropTable();
    options.clearBlobs();
    await options.ensureTable();
  }
  const report = await seed(deps, seedOptions);
  if (wantsReset) {
    await table.transact([{ kind: 'put', item: { ...RESET_MARKER_KEY, stamp: options.resetStamp as string, at: options.now() } }]);
  }
  say(report.freshStore ? `Seeded sample data (${report.scenarios.length} scenarios).` : 'The table already holds data; nothing was added.');
  return { reset: wantsReset, report };
}
