// Adding and changing sponsors, and the intake contact. Text is trimmed here: the store keeps the email exactly as given.
import type { AdminSponsorDto, CreateSponsorRequest, IntakeContactDto, PutIntakeContactRequest, SponsorHistoryDto, UpdateSponsorRequest } from '@intake/shared/api/sponsors';
import { ConflictError } from '@intake/shared/ports/errors';
import type { AuthContext } from '@intake/shared/ports/models';
import { DuplicateEmailError, type SponsorInput } from '@intake/shared/ports/sponsors';
import { DomainError, notFound } from '../../http/domainError.ts';
import type { SponsorDeps } from './deps.ts';
import { actorOf, requireSponsorAction, toAdminDto } from './shared.ts';

const clean = (r: CreateSponsorRequest): SponsorInput => ({ name: r.name.trim(), email: r.email.trim(), department: r.department.trim(), title: r.title.trim(), active: r.active });

function duplicate(error: DuplicateEmailError, email: string): DomainError {
  const message = `${email} is already used by ${error.otherName}. Each sponsor needs a different email.`;
  return new DomainError('DUPLICATE_EMAIL', message, { fieldErrors: { email: [message] } });
}

export async function createSponsor(deps: SponsorDeps, actor: AuthContext, request: CreateSponsorRequest): Promise<AdminSponsorDto> {
  requireSponsorAction('manageSponsors', actor);
  const input = clean(request);
  try {
    return toAdminDto(await deps.sponsors.create({ ...input, id: deps.ids.ulid() }, actorOf(actor), deps.clock.now()));
  } catch (error) {
    if (error instanceof DuplicateEmailError) throw duplicate(error, input.email);
    if (error instanceof ConflictError) throw new DomainError('CONFLICT', 'This was changed by someone else. Reload and try again.', { entity: 'sponsor' });
    throw error;
  }
}

export async function updateSponsor(deps: SponsorDeps, actor: AuthContext, sponsorId: string, request: UpdateSponsorRequest): Promise<AdminSponsorDto> {
  requireSponsorAction('manageSponsors', actor);
  const input = clean(request);
  try {
    const stored = await deps.sponsors.update(sponsorId, request.expectedVersion, input, actorOf(actor), deps.clock.now());
    if (!stored) throw notFound('That sponsor was not found.');
    return toAdminDto(stored);
  } catch (error) {
    if (error instanceof DuplicateEmailError) throw duplicate(error, input.email);
    if (error instanceof ConflictError) {
      throw new DomainError('CONFLICT', 'This sponsor was changed by someone else. Reload and try again.', { entity: 'sponsor', ...(error.currentVersion === undefined ? {} : { currentVersion: error.currentVersion }) });
    }
    throw error;
  }
}

export async function sponsorHistory(deps: SponsorDeps, actor: AuthContext, sponsorId: string): Promise<SponsorHistoryDto> {
  requireSponsorAction('manageSponsors', actor);
  if (!(await deps.sponsors.get(sponsorId))) throw notFound('That sponsor was not found.');
  const events = await deps.sponsors.history(sponsorId);
  return { items: events.map((e) => ({ kind: e.kind, fields: [...e.fields], byName: e.actor.name, at: e.at })) };
}

export async function putIntakeContact(deps: SponsorDeps, actor: AuthContext, request: PutIntakeContactRequest): Promise<IntakeContactDto> {
  requireSponsorAction('manageSponsors', actor);
  const contact = request.contact ? { name: request.contact.name.trim(), email: request.contact.email.trim() } : null;
  try {
    const stored = await deps.settings.putIntakeContact(contact, request.expectedVersion, actorOf(actor), deps.clock.now());
    return { contact: stored.contact, version: stored.version };
  } catch (error) {
    if (error instanceof ConflictError) {
      throw new DomainError('CONFLICT', 'The intake contact was changed by someone else. Reload and try again.', { entity: 'setting', ...(error.currentVersion === undefined ? {} : { currentVersion: error.currentVersion }) });
    }
    throw error;
  }
}
