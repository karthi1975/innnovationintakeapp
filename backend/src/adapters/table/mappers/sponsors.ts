// Sponsor, email-guard, sponsor-event and intake-contact-setting items (ARCH-approved-sponsors 3.1). None is in a GSI.
import type { IntakeContactSetting, SponsorEvent, SponsorRecord } from '@intake/shared/ports/sponsors';
import type { TableItem } from '../ItemTable.ts';
import { keys } from './keys.ts';

function strip(item: TableItem): Record<string, unknown> {
  const { pk: _pk, sk: _sk, entity: _e, ...rest } = item;
  void _pk;
  void _sk;
  void _e;
  return rest;
}

const defined = (attrs: Record<string, unknown>): Record<string, unknown> => Object.fromEntries(Object.entries(attrs).filter(([, v]) => v !== undefined));

export function sponsorItem(r: SponsorRecord): TableItem {
  return { ...keys.sponsor(r.id), entity: 'sponsor', ...defined({ ...r }) };
}

export function sponsorFromItem(item: TableItem): SponsorRecord {
  return strip(item) as unknown as SponsorRecord;
}

/** The unique-email guard: one item per email key, naming the sponsor that holds it. */
export function emailGuardItem(emailKey: string, sponsorId: string): TableItem {
  return { ...keys.sponsorEmail(emailKey), entity: 'sponsorEmail', sponsorId };
}

export function sponsorEventItem(e: SponsorEvent, ulid: string): TableItem {
  return { ...keys.sponsorEvent(e.sponsorId, e.at, ulid), entity: 'sponsorEvent', ...defined({ ...e }) };
}

export function sponsorEventFromItem(item: TableItem): SponsorEvent {
  return strip(item) as unknown as SponsorEvent;
}

export function settingItem(s: IntakeContactSetting): TableItem {
  return { ...keys.intakeContactSetting, entity: 'setting', ...defined({ ...s }) };
}

export function settingFromItem(item: TableItem): IntakeContactSetting {
  return strip(item) as unknown as IntakeContactSetting;
}
