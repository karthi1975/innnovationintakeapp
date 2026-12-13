// Reading the approved list: active only for everyone, everything (and the setting version) for an admin.
import type { AdminSponsorListDto, SponsorListDto } from '@intake/shared/api/sponsors';
import type { AuthContext } from '@intake/shared/ports/models';
import type { SponsorDeps } from './deps.ts';
import { requireSponsorAction, toAdminDto, toOption } from './shared.ts';

export async function listSponsors(deps: SponsorDeps, actor: AuthContext): Promise<SponsorListDto> {
  requireSponsorAction('readSponsors', actor);
  const [all, setting] = await Promise.all([deps.sponsors.list(), deps.settings.getIntakeContact()]);
  return { items: all.filter((s) => s.active).map(toOption), contact: setting.contact };
}

export async function listAdminSponsors(deps: SponsorDeps, actor: AuthContext): Promise<AdminSponsorListDto> {
  requireSponsorAction('manageSponsors', actor);
  const [all, setting] = await Promise.all([deps.sponsors.list(), deps.settings.getIntakeContact()]);
  return { items: all.map(toAdminDto), contact: setting.contact, contactVersion: setting.version };
}
