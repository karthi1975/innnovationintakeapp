// A request stays on the version it was sent on, so a list that reads by stage or IT domain must know the ids of every published version,
// not only the current one. A published version never changes and is cached; a type with one version costs nothing more.
import type { Definition } from '@intake/shared/definitions/types';
import type { DefinitionProvider } from '@intake/shared/ports/index';

/** Every published version, the current one first and then newest first. */
export async function publishedVersions(definitions: DefinitionProvider, current: Definition): Promise<Definition[]> {
  if (current.version <= 1) return [current];
  const others = (await definitions.listVersions(current.typeId)).filter((v) => v !== current.version).sort((a, b) => b - a);
  const read = await Promise.all(others.map((v) => definitions.getPublished(current.typeId, v)));
  return [current, ...read.filter((d): d is Definition => d !== null)];
}
