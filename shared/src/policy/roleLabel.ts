// A person's role in words, for places that must name a role and never a person (what the owner reads about who added or
// removed a file, who confirmed a score). The IT domain is named by its label: "Security reviewer".
import type { AuthContext } from '../ports/models.ts';

export const BA_LABEL = 'Business analyst';
export const ADMIN_LABEL = 'Administrator';

/**
 * The role a person acted in. A business analyst, then an administrator, then a reviewer of the first domain they hold
 * (preferring one of `preferDomains`); anyone else is "Staff". `domains` maps a domain id to its label.
 */
export function roleLabelOf(roles: AuthContext['roles'], domains: readonly { id: string; label: string }[], preferDomains: readonly string[] = []): string {
  if (roles.includes('ba')) return BA_LABEL;
  if (roles.includes('admin')) return ADMIN_LABEL;
  const held = roles.filter((r) => r.startsWith('domain:')).map((r) => r.slice('domain:'.length));
  const domain = held.find((d) => preferDomains.includes(d)) ?? held[0];
  return domain !== undefined ? reviewerLabel(domains.find((d) => d.id === domain)?.label ?? domain) : 'Staff';
}

/** "Security reviewer". */
export const reviewerLabel = (domainLabel: string): string => `${domainLabel} reviewer`;
