import type { Role, Transition } from '../../definitions/types.ts';
import type { AuthContext } from '../../ports/models.ts';

/** Anyone signed in may be a submitter; they are the submitter of a request only when they own it. */
export const isOwner = (actor: Pick<AuthContext, 'oid'>, sub: { submitter: { oid: string } }): boolean => actor.oid === sub.submitter.oid;

/** `submitter` means "owner of this record"; every other role is read from the signed-in roles. */
export function actorHoldsRole(actor: Pick<AuthContext, 'oid' | 'roles'>, role: Role, sub: { submitter: { oid: string } }): boolean {
  return role === 'submitter' ? isOwner(actor, sub) : actor.roles.includes(role);
}

export function actorMayRun(actor: Pick<AuthContext, 'oid' | 'roles'>, t: Pick<Transition, 'roles'>, sub: { submitter: { oid: string } }): boolean {
  return t.roles.some((r) => actorHoldsRole(actor, r, sub));
}
