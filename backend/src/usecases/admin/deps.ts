// What the admin use-cases need: ports only.
import type { Capabilities } from '@intake/shared/api/me';
import type { Clock, DefinitionProvider, DefinitionStore, IdGenerator } from '@intake/shared/ports/index';

export interface AdminDeps {
  definitions: DefinitionProvider;
  definitionStore: DefinitionStore;
  clock: Clock;
  ids: IdGenerator;
  capabilities: Capabilities;
}
