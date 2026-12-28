// A person's role in words, for places that must name a role and never a person (what the owner reads about who added or
// removed a file, who confirmed a score). The IT domain is named by its label: "Security reviewer".
import type { AuthContext } from '../ports/models.ts';

export const BA_LABEL = 'Business analyst';
export const COORDINATOR_LABEL = 'Intake coordinator';
export const ADMIN_LABEL = 'Administrator';

type Flow = { workflow: { routingConfirmation?: 'required' | 'none' | undefined } };

/**
 * What the `ba` role is called on a request type. Where the requester's own answers route the request (the IT request) it is the intake
 * coordinator; the older types say "business analyst".
 */
export const intakeRoleLabel = (def: Flow): string => (def.workflow.routingConfirmation === 'none' ? COORDINATOR_LABEL : BA_LABEL);

/** A role label kept on a record, as it is shown: records of an IT request stored before may still say "Business analyst". */
export const shownRoleLabel = (def: Flow, stored: string): string => (stored === BA_LABEL ? intakeRoleLabel(def) : stored);

/** The same role inside a sentence: "the intake coordinator", or "the analyst" as the older types say it. */
export const intakeRoleInText = (def: Flow): string => (intakeRoleLabel(def) === COORDINATOR_LABEL ? 'the intake coordinator' : 'the analyst');

/**
 * The role a person acted in. A business analyst, then an administrator, then a reviewer of the first domain they hold
 * (preferring one of `preferDomains`); anyone else is "Staff". `domains` maps a domain id to its label. `intakeLabel`: `intakeRoleLabel(def)`.
 */
export function roleLabelOf(roles: AuthContext['roles'], domains: readonly { id: string; label: string }[], preferDomains: readonly string[] = [], intakeLabel: string = BA_LABEL): string {
  if (roles.includes('ba')) return intakeLabel;
  if (roles.includes('admin')) return ADMIN_LABEL;
  const held = roles.filter((r) => r.startsWith('domain:')).map((r) => r.slice('domain:'.length));
  const domain = held.find((d) => preferDomains.includes(d)) ?? held[0];
  return domain !== undefined ? reviewerLabel(domains.find((d) => d.id === domain)?.label ?? domain) : 'Staff';
}

/** "Security reviewer". */
export const reviewerLabel = (domainLabel: string): string => `${domainLabel} reviewer`;
