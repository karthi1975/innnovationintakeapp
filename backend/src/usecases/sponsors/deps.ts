// What the sponsor use-cases need: ports only.
import type { Clock, IdGenerator } from '@intake/shared/ports/index';
import type { SettingsStore, SponsorStore } from '@intake/shared/ports/sponsors';

export interface SponsorDeps {
  sponsors: SponsorStore;
  settings: SettingsStore;
  clock: Clock;
  ids: IdGenerator;
}
