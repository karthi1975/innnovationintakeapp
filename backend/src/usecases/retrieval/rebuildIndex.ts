// Admin rebuild of a type's request index (ARCH-ai-assistance 2.0.5): re-creates the entry of every sent request, drops entries of
// requests that are no longer sent. Used after the indexed field list or the model changes. Runs inline (no job per request).
import type { TypeId } from '@intake/shared/definitions/types';
import { can } from '@intake/shared/policy/index';
import type { AuthContext, PageRequest } from '@intake/shared/ports/models';
import { DomainError, notFound } from '../../http/domainError.ts';
import { refusal, fromAggregate } from '../submissions/access.ts';
import { publishedVersions } from '../submissions/publishedVersions.ts';
import { requestCorpusKey, requestsCorpusOf, type IndexRunDeps } from './deps.ts';
import { writeIndexEntry } from './indexRequest.ts';

export interface RebuildIndexResult {
  typeId: TypeId;
  /** Requests whose entry was written. */
  indexed: number;
  /** Of those, how many ended with words only although vectors were requested. */
  wordsOnly: number;
  /** Entries removed because their request is no longer sent. */
  removed: number;
}

const PAGE = 100;

export async function rebuildIndex(deps: IndexRunDeps, actor: AuthContext | undefined, typeId: TypeId): Promise<RebuildIndexResult> {
  const decision = can('rebuildIndex', actor, {});
  if (!decision.allowed) throw refusal(decision);
  if (!deps.retrieval) throw new DomainError('UNPROCESSABLE', 'Similar-request search is not set up here.');
  const def = await deps.definitions.getPublished(typeId);
  if (!def) throw notFound('That request type was not found.');
  if (requestsCorpusOf(def) === undefined) throw new DomainError('UNPROCESSABLE', 'This request type does not use similar-request search.');

  const key = requestCorpusKey(typeId);
  const seen = new Set<string>();
  let indexed = 0;
  let wordsOnly = 0;
  // A request may wait in a stage that only an earlier version has. Missing it here would also remove its entry below.
  const versions = await publishedVersions(deps.definitions, def);
  const stageIds = new Set(versions.flatMap((v) => v.workflow.stages.filter((s) => s.kind !== 'draft').map((s) => s.id)));
  for (const stageId of stageIds) {
    let page: PageRequest = { limit: PAGE };
    for (;;) {
      const result = await deps.submissionReader.listByStage(typeId, stageId, page);
      for (const summary of result.items) {
        const agg = await deps.submissionReader.load(summary.id);
        if (!agg) continue;
        const loaded = await fromAggregate(deps, agg, []);
        const outcome = await writeIndexEntry(deps, loaded.ws, loaded.def);
        seen.add(summary.id);
        if (outcome === 'skipped') continue;
        indexed += 1;
        if (outcome.embedFailed) wordsOnly += 1;
      }
      if (!result.cursor) break;
      page = { limit: PAGE, cursor: result.cursor };
    }
  }
  let removed = 0;
  for (const entry of (await deps.retrieval.index.loadCorpus(key)).entries) {
    if (seen.has(entry.id)) continue;
    await deps.retrieval.index.deleteEntry(key, entry.id);
    removed += 1;
  }
  return { typeId, indexed, wordsOnly, removed };
}
