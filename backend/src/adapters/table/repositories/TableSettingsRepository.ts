// `SettingsStore` over the table (ARCH-approved-sponsors 3.1): one item, `SETTINGS / INTAKE_CONTACT`, guarded by its version.
import { ConflictError } from '@intake/shared/ports/errors';
import type { Contact } from '@intake/shared/definitions/doors';
import type { IsoTimestamp } from '@intake/shared/ports/models';
import type { IntakeContactSetting, SettingsStore, SponsorActor } from '@intake/shared/ports/sponsors';
import { TransactionCancelledError, type ItemTable } from '../ItemTable.ts';
import { keys } from '../mappers/keys.ts';
import { settingFromItem, settingItem } from '../mappers/sponsors.ts';

export class TableSettingsRepository implements SettingsStore {
  constructor(private readonly table: ItemTable) {}

  async getIntakeContact(): Promise<IntakeContactSetting> {
    const item = await this.table.get(keys.intakeContactSetting, { consistent: true });
    return item ? settingFromItem(item) : { contact: null, version: 0 };
  }

  async putIntakeContact(contact: Contact | null, expectedVersion: number, actor: SponsorActor, at: IsoTimestamp): Promise<IntakeContactSetting> {
    const current = await this.getIntakeContact();
    if (current.version !== expectedVersion) throw new ConflictError('setting', current.version);
    // The sample marker is kept: an Admin edit of the sample contact does not turn it into a real one by accident.
    const next: IntakeContactSetting = { contact, ...(current.sample ? { sample: true as const } : {}), version: expectedVersion + 1, updatedAt: at, updatedBy: actor };
    try {
      await this.table.transact([{ kind: 'put', item: settingItem(next), condition: expectedVersion === 0 ? { kind: 'notExists' } : { kind: 'versionEquals', value: expectedVersion } }]);
    } catch (error) {
      if (!(error instanceof TransactionCancelledError) || !error.reasons.includes('conditionFailed')) throw error;
      throw new ConflictError('setting', (await this.getIntakeContact()).version);
    }
    return next;
  }
}
