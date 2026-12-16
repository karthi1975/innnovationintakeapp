export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

import type { CurrentUser, Domain } from '../types.ts';
import { DOMAINS } from '../types.ts';

export interface Persona extends CurrentUser {
  /** What sample data this person owns (shown beside the name). */
  hint: string;
  /** True when the server sent this person (`GET /api/local/personas`): its hint is then shown as it is. */
  fromServer?: true;
}

/** One person as `GET /api/local/personas` lists them. */
export interface ServerPersona {
  id: string;
  name: string;
  roles: string[];
  hint: string;
}

const DOMAIN_OF_SERVER_ID: Record<string, Domain> = Object.fromEntries(
  ([['security', 'Security'], ['compliance', 'Compliance'], ['legal', 'Legal'], ['architecture', 'Architecture'], ['data', 'Data'], ['applications', 'Applications/Portfolio'], ['innovation', 'Innovation'], ['ai', 'AI'], ['projectManagement', 'Project Management']] as const),
);

/** The picker's people from the server's list; null when the list is unusable (the built-in list then stays). */
export function personasFromServer(items: readonly ServerPersona[]): Persona[] | null {
  if (!Array.isArray(items) || items.length === 0) return null;
  const out: Persona[] = [];
  for (const i of items) {
    if (typeof i?.id !== 'string' || typeof i.name !== 'string' || !Array.isArray(i.roles)) return null;
    const domains = i.roles.flatMap((r: string) => (r.startsWith('domain:') && DOMAIN_OF_SERVER_ID[r.slice(7)] ? [DOMAIN_OF_SERVER_ID[r.slice(7)] as Domain] : []));
    const role = i.roles.includes('admin') ? 'admin' : i.roles.includes('ba') ? 'ba' : domains.length > 0 ? 'reviewer' : 'submitter';
    const hint = typeof i.hint === 'string' ? i.hint : '';
    // The server's own words: an analyst listed as "Intake coordinator: ..." is called that, not "BA".
    out.push({ id: i.id, displayName: i.name, role, domains, hint, fromServer: true, ...(role === 'ba' && /^intake coordinator/i.test(hint) ? { roleLabel: 'Intake coordinator' } : {}) });
  }
  return out;
}

/**
 * Seeded personas: at least one per role and one reviewer per domain, plus one reviewer with
 * two domains. TODO(T08): the backend serves GET /api/local/personas; ids must match its seed.
 */
const reviewer = (id: string, displayName: string, domains: Domain[]): Persona => ({
  id,
  displayName,
  role: 'reviewer',
  domains,
  hint: domains.join(' and '),
});

const DOMAIN_REVIEWER_NAMES: Record<Domain, string> = {
  Security: 'Dana Cho',
  Compliance: 'Cal Reyes',
  Legal: 'Lena Fox',
  Architecture: 'Art Nakamura',
  Data: 'Dev Patel',
  'Applications/Portfolio': 'Pia Olsen',
  Innovation: 'Ira Quinn',
  AI: 'Rae Kim',
  'Project Management': 'Lee Ortiz',
};

export const PERSONAS: readonly Persona[] = [
  { id: 'sam-ortiz', displayName: 'Sam Ortiz', role: 'submitter', domains: [], hint: 'Nursing; has requests at several stages' },
  { id: 'jamie-doe', displayName: 'Jamie Doe', role: 'submitter', domains: [], hint: 'has 1 draft' },
  { id: 'noor-haddad', displayName: 'Noor Haddad', role: 'submitter', domains: [], hint: 'has no requests, to try the empty screens and a first request' },
  { id: 'bea-lin', displayName: 'Bea Lin', role: 'ba', domains: [], hint: 'business analyst' },
  { id: 'ana-shah', displayName: 'Ana Shah', role: 'ba', domains: [], hint: 'second analyst, to try assignment' },
  ...DOMAINS.map((d) => reviewer(`reviewer-${d.toLowerCase().replace(/[^a-z]+/g, '-')}`, DOMAIN_REVIEWER_NAMES[d], [d])),
  reviewer('reviewer-two-domains', 'Mo Tanaka', ['Security', 'Compliance']),
  { id: 'ada-park', displayName: 'Ada Park', role: 'admin', domains: [], hint: 'administrator' },
];
