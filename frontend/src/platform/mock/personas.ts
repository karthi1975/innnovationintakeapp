export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

import type { CurrentUser, Domain } from '../types.ts';
import { DOMAINS } from '../types.ts';

export interface Persona extends CurrentUser {
  /** What sample data this person owns (shown beside the name). */
  hint: string;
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
