export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// Mock sign-in people (ARCH "Local run mode"). Ids match frontend/src/platform/mock/personas.ts,
// which sends the id in `X-Local-Persona`. All data here is synthetic.
import { DOMAINS } from '@intake/shared/definitions/seed/routing';
import type { AuthContext } from '@intake/shared/ports/models';

export interface PersonaRecord {
  /** The value of the `X-Local-Persona` header. */
  id: string;
  auth: AuthContext;
  /** Shown beside the name in the picker. */
  hint: string;
}

export const personaOid = (id: string): string => `local-oid-${id}`;

function person(id: string, name: string, roles: string[], hint: string, department?: string): PersonaRecord {
  const email = `${name.toLowerCase().replace(/[^a-z]+/g, '.')}@example.test`;
  return { id, hint, auth: { oid: personaOid(id), email, name, ...(department ? { department } : {}), roles } };
}

/** One reviewer per domain; the display names follow the frontend picker. */
const REVIEWER_NAMES: Record<string, string> = {
  security: 'Dana Cho',
  compliance: 'Cal Reyes',
  legal: 'Lena Fox',
  architecture: 'Art Nakamura',
  data: 'Dev Patel',
  applications: 'Pia Olsen',
  innovation: 'Ira Quinn',
  ai: 'Rae Kim',
  projectManagement: 'Lee Ortiz',
};

/** The frontend derives its ids from the frontend domain name: lower-case, runs of other characters become '-'. */
const FRONTEND_DOMAIN_NAME: Record<string, string> = { applications: 'Applications/Portfolio', projectManagement: 'Project Management' };
const reviewerId = (domainId: string, label: string): string =>
  `reviewer-${(FRONTEND_DOMAIN_NAME[domainId] ?? label).toLowerCase().replace(/[^a-z]+/g, '-')}`;

export const PERSONAS: readonly PersonaRecord[] = [
  person('sam-ortiz', 'Sam Ortiz', ['submitter'], 'Nursing; has requests at several stages', 'Nursing'),
  person('jamie-doe', 'Jamie Doe', ['submitter'], 'has 1 draft', 'Pharmacy'),
  person('noor-haddad', 'Noor Haddad', ['submitter'], 'has no requests, to try the empty screens and a first request', 'Radiology'),
  person('bea-lin', 'Bea Lin', ['ba'], 'business analyst', 'Innovation Office'),
  person('ana-shah', 'Ana Shah', ['ba'], 'second analyst, to try assignment', 'Innovation Office'),
  ...DOMAINS.map((d) => person(reviewerId(d.id, d.label), REVIEWER_NAMES[d.id] ?? d.label, [`domain:${d.id}`], `${d.label} reviewer`, 'IT Services')),
  person('reviewer-two-domains', 'Mo Tanaka', ['domain:security', 'domain:compliance'], 'Security and Compliance reviewer', 'IT Services'),
  person('ada-park', 'Ada Park', ['admin'], 'administrator', 'IT Services'),
];

export function findPersona(id: string): PersonaRecord | undefined {
  return PERSONAS.find((p) => p.id === id);
}

/** What `GET /api/local/personas` returns. */
export function personaListing(): { id: string; name: string; email: string; department?: string; roles: string[]; hint: string }[] {
  return PERSONAS.map((p) => ({
    id: p.id,
    name: p.auth.name,
    email: p.auth.email,
    ...(p.auth.department ? { department: p.auth.department } : {}),
    roles: p.auth.roles,
    hint: p.hint,
  }));
}
