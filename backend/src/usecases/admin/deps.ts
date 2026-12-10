// What the admin use-cases need: ports only.
import type { Capabilities } from '@intake/shared/api/me';
import type { Clock, DefinitionProvider, DefinitionStore } from '@intake/shared/ports/index';

export interface AdminDeps {
  definitions: DefinitionProvider;
  definitionStore: DefinitionStore;
  clock: Clock;
  capabilities: Capabilities;
}
