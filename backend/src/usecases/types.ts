// GET /api/types: the catalog with "startable" derived from the published definitions.
import type {
  DefinitionResponse,
  TypesResponse,
} from "@intake/shared/api/types";
import {
  projectDefinitionForSubmitter,
  readsWholeDefinition,
} from "@intake/shared/policy/index";
import type { DefinitionProvider } from "@intake/shared/ports/definitions";
import type { AuthContext } from "@intake/shared/ports/models";
import { notFound } from "../http/domainError.ts";

export interface TypesDeps {
  definitions: DefinitionProvider;
}

/** Open to every signed-in person, so the caller is not consulted. */
export async function listTypes(
  deps: TypesDeps,
  _ctx?: AuthContext,
): Promise<TypesResponse> {
  void _ctx;
  const catalog = await deps.definitions.listCatalog();
  const items = await Promise.all(
    catalog.map(async (entry) => {
      const published = await deps.definitions.getPublished(entry.id);
      return {
        id: entry.id,
        label: entry.label,
        description: entry.description,
        referencePrefix: entry.referencePrefix,
        order: entry.order,
        publishedVersion: published ? published.version : null,
        startable: published !== null,
        aiDraft:
          published !== null &&
          // A prefill task that only raises checks (output "checks") offers no "describe it" mode.
          published.aiTasks.some((t) => t.kind === "prefill" && t.output !== "checks") &&
          published.questions.some((q) => q.id === "basics.ideaNarrative"),
      };
    }),
  );
  return { items: items.sort((a, b) => a.order - b.order) };
}

/**
 * GET /api/types/{typeId}/definitions/{version}: a published version, so the browser can render the version a request
 * is pinned to (D-28). Staff (BA, admin, domain reviewers) read all of it; everyone else reads only what a submitter
 * can ever see. A version that is unknown or not published is 404 for everyone, so nothing is revealed about drafts.
 */
export async function getDefinition(
  deps: TypesDeps,
  actor: AuthContext,
  typeId: string,
  version: number,
): Promise<DefinitionResponse> {
  const definition = await deps.definitions.getPublished(typeId, version);
  if (!definition)
    throw notFound("That version of the request type was not found.");
  if (readsWholeDefinition(actor))
    return {
      typeId: definition.typeId,
      version: definition.version,
      audience: "staff",
      definition,
    };
  return {
    typeId: definition.typeId,
    version: definition.version,
    audience: "submitter",
    definition: projectDefinitionForSubmitter(definition),
  };
}
