// Pieces the sponsor use-cases share: the policy checks, the actor record and the DTO mappers.
import type { AdminSponsorDto, SponsorOptionDto } from '@intake/shared/api/sponsors';
import type { ErrorCode } from '@intake/shared/api/common';
import { can } from '@intake/shared/policy/index';
import type { PolicyAction } from '@intake/shared/policy/matrix';
import type { AuthContext } from '@intake/shared/ports/models';
import type { SponsorActor, SponsorRecord } from '@intake/shared/ports/sponsors';
import { DomainError } from '../../http/domainError.ts';

/** Every sponsor use-case runs its check here, so a route that forgot the pipeline check can never open one. */
export function requireSponsorAction(action: Extract<PolicyAction, 'readSponsors' | 'manageSponsors'>, actor: AuthContext): void {
  const decision = can(action, actor);
  if (!decision.allowed) throw new DomainError(decision.code as ErrorCode, decision.reasons[0] ?? "You don't have access to do this.");
}

export const actorOf = (actor: AuthContext): SponsorActor => ({ oid: actor.oid, name: actor.name });

/** What a person picking a sponsor sees: no audit, status or sample fields. */
export const toOption = (s: SponsorRecord): SponsorOptionDto => ({ id: s.id, name: s.name, email: s.email, department: s.department, title: s.title });

export const toAdminDto = (s: SponsorRecord): AdminSponsorDto => ({
  ...toOption(s),
  active: s.active,
  ...(s.sample ? { sample: true as const } : {}),
  updatedAt: s.updatedAt,
  updatedByName: s.updatedBy.name,
  version: s.version,
});
