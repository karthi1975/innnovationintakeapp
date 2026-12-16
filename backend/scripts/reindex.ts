// npm run local:reindex: rebuilds the similar-request index of the IT request, as the admin (ARCH-ai-assistance 2.0.5, 2.3 C3-R3).
// Prints counts only: how many requests were indexed, how many of those ended with words only, how many entries were removed.
// With LOCAL_ITR_EMBED=on it asks the embedding endpoint for one vector per request (the only outbound call, to the University
// endpoint); with it off, no call is made at all. Never prints any request text.
import { pathToFileURL } from 'node:url';
import { IT_REQUEST_TYPE_ID } from '@intake/shared/definitions/seed/index';
import type { HandlerDeps } from '../src/http/types.ts';
import { loadLocalConfig } from '../src/local/config.ts';
import { buildLocalRuntime } from '../src/local/deps.ts';
import { installNetworkGuard, OPENAI_LOCAL_ENDPOINT } from '../src/local/networkGuard.ts';
import { PERSONAS } from '../src/local/personas.ts';
import { rebuildIndex, type RebuildIndexResult } from '../src/usecases/retrieval/index.ts';

/** The admin persona of the local run. */
const ADMIN_ID = 'ada-park';

/** Rebuilds the index of the IT request as the local admin. Throws a plain-words error when similar-request search is not set up. */
export async function reindexItRequest(deps: HandlerDeps): Promise<RebuildIndexResult> {
  const admin = PERSONAS.find((p) => p.id === ADMIN_ID)!.auth;
  return rebuildIndex(deps, admin, IT_REQUEST_TYPE_ID);
}

export function reindexLines(result: RebuildIndexResult, embed: boolean): string[] {
  return [
    `Similar-request index rebuilt for ${result.typeId}. Embeddings: ${embed ? 'on' : 'off'}.`,
    `Indexed: ${result.indexed}. Words only: ${result.wordsOnly}. Removed: ${result.removed}.`,
  ];
}

async function main(): Promise<number> {
  const config = loadLocalConfig();
  // The database always; the embedding endpoint only when the switch is on.
  installNetworkGuard(config.itrEmbed ? [config.dynamoAllowed, OPENAI_LOCAL_ENDPOINT] : [config.dynamoAllowed]);
  const { deps } = buildLocalRuntime(config, { embed: config.itrEmbed });
  for (const line of reindexLines(await reindexItRequest(deps), config.itrEmbed)) console.log(line);
  return 0;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then(
    (code) => process.exit(code),
    (error: unknown) => {
      console.error(error instanceof Error ? error.message : 'That did not work.');
      process.exit(1);
    },
  );
}
