// Approved sponsors API (ARCH-approved-sponsors 3.2 and 3.3). Pure types shared by the server and the screens.
// `GET /api/sponsors` needs `readSponsors` (any signed-in person) and returns active sponsors only, never audit fields.
// Every `/api/admin/sponsors*` and `/api/admin/settings/intake-contact` route needs `manageSponsors` (admin only).
//
// Errors: 400 `VALIDATION` (a field rule), 404 `NOT_FOUND`, 409 `DUPLICATE_EMAIL` (another sponsor has that email; the
// message names that sponsor), 409 `CONFLICT` (stale `expectedVersion`; `error.entity` is `sponsor` or `setting`).
import type { Contact } from '../definitions/doors.ts';
import type { IsoTimestamp } from '../ports/models.ts';

/** What a person sees when picking a sponsor. No audit fields, no `active`, no `sample`. */
export interface SponsorOptionDto {
  id: string;
  name: string;
  email: string;
  department: string;
  title: string;
}

/** Active sponsors sorted by name, plus the intake contact shown when the sponsor is not on the list. */
export interface SponsorListDto {
  items: SponsorOptionDto[];
  contact: Contact | null;
}

/** One row of the admin list (active and inactive). */
export interface AdminSponsorDto extends SponsorOptionDto {
  active: boolean;
  sample?: true;
  updatedAt: IsoTimestamp;
  updatedByName: string;
  /** Pass this back as `expectedVersion` when updating. */
  version: number;
}

export interface AdminSponsorListDto {
  items: AdminSponsorDto[];
  contact: Contact | null;
  /** Pass this back as `expectedVersion` when changing the intake contact (0 = never set). */
  contactVersion: number;
}

/** Name, department and title: trimmed, 1 to 120 characters. Email: a valid address, at most 254. */
export interface CreateSponsorRequest {
  name: string;
  email: string;
  department: string;
  title: string;
  active: boolean;
}

export interface UpdateSponsorRequest extends CreateSponsorRequest {
  expectedVersion: number;
}

export type SponsorEventKind = 'added' | 'changed' | 'deactivated' | 'reactivated';

export interface SponsorHistoryItemDto {
  kind: SponsorEventKind;
  /** Names of the fields that changed, never their values. */
  fields: string[];
  byName: string;
  at: IsoTimestamp;
}

export interface SponsorHistoryDto {
  items: SponsorHistoryItemDto[];
}

/** `contact: null` clears the contact. Name 1 to 120 characters, email valid. */
export interface PutIntakeContactRequest {
  contact: Contact | null;
  expectedVersion: number;
}

/** The new contact setting after a successful `PUT`. */
export interface IntakeContactDto {
  contact: Contact | null;
  version: number;
}
