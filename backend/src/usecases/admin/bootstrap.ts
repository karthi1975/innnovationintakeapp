// bootstrapDefinitions (ARCH "Definition lifecycle", ADR-1): fills an EMPTY store from the seed and
// never overwrites anything. Runs as actor `system:seed`, locally on start and after deploy.
//   - each catalog entry that is missing is created (with no published version);
//   - a type that has seed content and no published version is linted, then published as version 1.
// Safe to run twice, and safe if two runs overlap (the loser's conflict means "already done").
import {
  REQUEST_TYPE_CATALOG,
  INNOVATION_DEFINITION,
  DOMAIN_TYPE_DEFINITIONS,
  PUBLISH_ON_SEED,
  IT_REQUEST_TYPE,
  IT_REQUEST_DEFINITION,
  IT_REQUEST_AI_DEFINITION,
  IT_REQUEST_CHECKS_AI_DEFINITION,
  itRequestVariant,
  type ItRequestVariantOptions,
} from '@intake/shared/definitions/seed/index';
import type { Definition, RequestType, TypeId } from '@intake/shared/definitions/types';
import { runRoutingExamples } from '@intake/shared/engine/routing/examples';
import { lintDefinition } from '@intake/shared/lint/lint';
import type { RunRoutingExamples } from '@intake/shared/lint/types';
import { ConflictError } from '@intake/shared/ports/errors';
import type { DefinitionProvider, DefinitionStore } from '@intake/shared/ports/definitions';

export const SEED_ACTOR = 'system:seed';
export const SEED_NOTES = 'The first version. It came with the app.';
/** The note stores filled before this wording hold. It is never rewritten there; `versions.ts` shows it as `SEED_NOTES`. */
export const OLD_SEED_NOTES = 'Initial version from the seed.';

export interface BootstrapDeps {
  definitions: DefinitionProvider;
  store: DefinitionStore;
}

export interface BootstrapSeed {
  catalog: readonly RequestType[];
  /** Seed content by type; types without content stay unpublished (listed, not startable). */
  definitions: Readonly<Record<TypeId, Definition>>;
}

export const DEFAULT_SEED: BootstrapSeed = {
  catalog: REQUEST_TYPE_CATALOG,
  definitions: {
    [INNOVATION_DEFINITION.typeId]: INNOVATION_DEFINITION,
    // The domain types listed in PUBLISH_ON_SEED are published at version 1 too (ARCH-domain-request-types §5).
    ...Object.fromEntries(DOMAIN_TYPE_DEFINITIONS.filter((d) => PUBLISH_ON_SEED.includes(d.typeId)).map((d) => [d.typeId, d])),
  },
};

/**
 * The front door (ARCH-intelligent-routing §7.1, ADR-R5): one catalog entry, "IT request", published at version 1. The local
 * run uses it by default; `DEFAULT_SEED` is unchanged.
 */
export const FRONT_DOOR_SEED: BootstrapSeed = {
  catalog: [IT_REQUEST_TYPE],
  definitions: { [IT_REQUEST_DEFINITION.typeId]: IT_REQUEST_DEFINITION },
};

/** The front door with AI-suggested routing answers on (IR-12): the same type, version 1 being the variant. Used only when LOCAL_ITR_AI=on. */
export const FRONT_DOOR_AI_SEED: BootstrapSeed = {
  catalog: [IT_REQUEST_TYPE],
  definitions: { [IT_REQUEST_AI_DEFINITION.typeId]: IT_REQUEST_AI_DEFINITION },
};

/** The front door with the AI layer of the checks before Send on and no suggested answers (IR-A16): used only when LOCAL_ITR_CHECKS_AI=on. */
export const FRONT_DOOR_CHECKS_AI_SEED: BootstrapSeed = {
  catalog: [IT_REQUEST_TYPE],
  definitions: { [IT_REQUEST_CHECKS_AI_DEFINITION.typeId]: IT_REQUEST_CHECKS_AI_DEFINITION },
};

/**
 * The front door with the chosen AI layers (LOCAL_ITR_AI, LOCAL_ITR_CHECKS_AI, LOCAL_ITR_BRIEF, LOCAL_ITR_INSIGHTS), built by composing the layers over the
 * base definition. With none it is `FRONT_DOOR_SEED`.
 */
export function frontDoorSeed(options: ItRequestVariantOptions = {}): BootstrapSeed {
  if (options.ai !== true && options.checksAi !== true && options.brief !== true && options.insights !== true && options.routingAdds !== true) return FRONT_DOOR_SEED;
  const definition = itRequestVariant(options);
  return { catalog: [IT_REQUEST_TYPE], definitions: { [definition.typeId]: definition } };
}

export interface BootstrapResult {
  catalogCreated: TypeId[];
  published: { typeId: TypeId; version: number }[];
}

/** Adapts the routing engine's example runner to the linter's injected shape. */
const examplesRunner: RunRoutingExamples = (def) =>
  runRoutingExamples(def)
    .filter((o) => !o.passed)
    .map((o) => ({ exampleId: o.id, message: o.diff.join('; ') }));

export async function bootstrapDefinitions(deps: BootstrapDeps, seed: BootstrapSeed = DEFAULT_SEED): Promise<BootstrapResult> {
  const { definitions, store } = deps;
  const result: BootstrapResult = { catalogCreated: [], published: [] };

  for (const type of seed.catalog) {
    if (await definitions.getCatalogEntry(type.id)) continue;
    try {
      await store.putCatalogEntry({ ...type, publishedVersion: null, version: 1 }, null);
      result.catalogCreated.push(type.id);
    } catch (error) {
      if (!(error instanceof ConflictError)) throw error;
    }
  }

  for (const type of seed.catalog) {
    const content = seed.definitions[type.id];
    if (!content) continue;
    const entry = await definitions.getCatalogEntry(type.id);
    if (!entry || entry.publishedVersion !== null) continue;
    const lint = lintDefinition(content, { runRoutingExamples: examplesRunner });
    if (lint.errors.length > 0) {
      const first = lint.errors.slice(0, 5).map((e) => `${e.rule}: ${e.message}`).join('; ');
      throw new Error(`The seed definition "${type.id}" does not pass the linter (${lint.errors.length} error(s)): ${first}`);
    }
    try {
      const version = await store.publish(type.id, content, null, SEED_NOTES, SEED_ACTOR);
      result.published.push({ typeId: type.id, version });
    } catch (error) {
      if (!(error instanceof ConflictError)) throw error;
    }
  }
  return result;
}
