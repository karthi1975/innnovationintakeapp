// Sponsor ports (ARCH-approved-sponsors 3.1 and 3.2). The approved list is reference data for the whole app, not part
// of a definition. There is no delete: "remove" is `active: false`, so a sponsor id named on any request always resolves.
import type { Contact } from '../definitions/doors.ts';
import type { SponsorEventKind } from '../api/sponsors.ts';
import type { IsoTimestamp } from './models.ts';

/** Who did a write. Recorded on the item and on its event. */
export interface SponsorActor {
  oid: string;
  name: string;
}

/** A stored sponsor. `emailKey` is the email trimmed and lower-cased; it is unique across sponsors. */
export interface SponsorRecord {
  id: string;
  name: string;
  /** As entered. */
  email: string;
  emailKey: string;
  department: string;
  title: string;
  active: boolean;
  sample?: true;
  createdAt: IsoTimestamp;
  createdBy: SponsorActor;
  updatedAt: IsoTimestamp;
  updatedBy: SponsorActor;
  /** Starts at 1; goes up by one with every update. */
  version: number;
}

/** The editable fields of a sponsor. `emailKey` is derived by the store from `email`. */
export interface SponsorInput {
  name: string;
  email: string;
  department: string;
  title: string;
  active: boolean;
  sample?: true;
}

/** One history entry. `fields` names what changed, never the values. */
export interface SponsorEvent {
  sponsorId: string;
  kind: SponsorEventKind;
  fields: string[];
  actor: SponsorActor;
  at: IsoTimestamp;
}

/**
 * Sponsor storage.
 *
 * Contract: `list` returns every sponsor (active and inactive), all pages, ordered by name (case-insensitive) then id;
 * callers filter by `active`. `get` returns null when the id is unknown. `create` stores the sponsor at version 1 with
 * its email guard and an `added` event in ONE transaction; it throws `ConflictError('sponsor')` when the id exists, and
 * `DuplicateEmailError` when another sponsor already has that email (compared on the lower-cased, trimmed key).
 * `update` throws `ConflictError('sponsor', currentVersion)` unless the stored `version` equals `expectedVersion`, and
 * `DuplicateEmailError` when the new email belongs to another sponsor; an email change frees the old email in the same
 * transaction; it returns the stored record at `expectedVersion + 1` and appends one event (`deactivated` or
 * `reactivated` when `active` flips, otherwise `changed`; `fields` lists the changed field names). It returns null when
 * the id is unknown. Nothing is ever deleted. `history` returns the events of one sponsor, oldest first.
 */
export interface SponsorStore {
  list(): Promise<SponsorRecord[]>;
  get(id: string): Promise<SponsorRecord | null>;
  create(input: SponsorInput & { id: string }, actor: SponsorActor, at: IsoTimestamp): Promise<SponsorRecord>;
  update(id: string, expectedVersion: number, patch: SponsorInput, actor: SponsorActor, at: IsoTimestamp): Promise<SponsorRecord | null>;
  history(id: string): Promise<SponsorEvent[]>;
}

/**
 * The history events one save writes. A save that changes the status and other boxes is two events ("changed", then
 * "made inactive" or "made active again"), so the field change is never hidden behind the status line.
 */
export function sponsorEventsFor(sponsorId: string, changed: readonly string[], nowActive: boolean, wasActive: boolean, actor: SponsorActor, at: IsoTimestamp): SponsorEvent[] {
  const others = changed.filter((f) => f !== 'active');
  const events: SponsorEvent[] = [];
  if (others.length > 0 || nowActive === wasActive) events.push({ sponsorId, kind: 'changed', fields: [...others], actor, at });
  if (nowActive !== wasActive) events.push({ sponsorId, kind: nowActive ? 'reactivated' : 'deactivated', fields: ['active'], actor, at });
  return events;
}

/** Thrown by `SponsorStore` when another sponsor already has the email. Carries that sponsor's name for the 409 message. */
export class DuplicateEmailError extends Error {
  readonly otherName: string;
  constructor(otherName: string) {
    super('duplicate sponsor email');
    this.name = 'DuplicateEmailError';
    this.otherName = otherName;
  }
}

/** The stored intake contact setting. `version` is 0 until it is first written. */
export interface IntakeContactSetting {
  contact: Contact | null;
  sample?: true;
  version: number;
  updatedAt?: IsoTimestamp;
  updatedBy?: SponsorActor;
}

/**
 * App settings (today only the intake contact shown when a sponsor is not on the list).
 *
 * Contract: `getIntakeContact` never fails for a missing item: it returns `{ contact: null, version: 0 }`.
 * `putIntakeContact` throws `ConflictError('setting', currentVersion)` unless the stored version equals
 * `expectedVersion` (0 = never written); it stores version `expectedVersion + 1` and returns the stored setting.
 */
export interface SettingsStore {
  getIntakeContact(): Promise<IntakeContactSetting>;
  putIntakeContact(contact: Contact | null, expectedVersion: number, actor: SponsorActor, at: IsoTimestamp): Promise<IntakeContactSetting>;
}
