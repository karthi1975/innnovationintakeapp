import { describe, expect, it } from 'vitest';
import { MockAuthenticator, PERSONA_HEADER } from './auth.ts';
import { PERSONAS, findPersona, personaListing } from './personas.ts';
import { checkPersonas } from './seed/index.ts';

// The ids the frontend persona picker sends (frontend/src/platform/mock/personas.ts), listed here because
// the backend may not import the frontend.
const FRONTEND_IDS = [
  'sam-ortiz', 'jamie-doe', 'noor-haddad', 'bea-lin', 'ana-shah',
  'reviewer-security', 'reviewer-compliance', 'reviewer-legal', 'reviewer-architecture', 'reviewer-data',
  'reviewer-applications-portfolio', 'reviewer-innovation', 'reviewer-ai', 'reviewer-project-management',
  'reviewer-two-domains', 'ada-park',
];

describe('personas and MockAuthenticator', () => {
  const auth = new MockAuthenticator();

  it('has exactly the ids the frontend picker sends, unique ids and oids', () => {
    expect(PERSONAS.map((p) => p.id).sort()).toEqual([...FRONTEND_IDS].sort());
    expect(() => checkPersonas(PERSONAS)).not.toThrow();
    expect(() => checkPersonas([PERSONAS[0]!, PERSONAS[0]!])).toThrow(/duplicate/);
  });

  it('gives one reviewer per domain, one with two domains, a BA pair and an admin', () => {
    expect(findPersona('reviewer-security')?.auth.roles).toEqual(['domain:security']);
    expect(findPersona('reviewer-applications-portfolio')?.auth.roles).toEqual(['domain:applications']);
    expect(findPersona('reviewer-project-management')?.auth.roles).toEqual(['domain:projectManagement']);
    expect(findPersona('reviewer-two-domains')?.auth.roles).toEqual(['domain:security', 'domain:compliance']);
    expect(findPersona('bea-lin')?.auth.roles).toEqual(['ba']);
    expect(findPersona('ada-park')?.auth.roles).toEqual(['admin']);
    expect(personaListing()).toHaveLength(PERSONAS.length);
  });

  it('maps the header to a caller, and anything else to null', async () => {
    const sam = await auth.authenticate({ headers: { [PERSONA_HEADER]: 'sam-ortiz' } });
    expect(sam).toMatchObject({ name: 'Sam Ortiz', department: 'Nursing', roles: ['submitter'] });
    expect(sam?.oid).toBe(findPersona('sam-ortiz')?.auth.oid);
    for (const headers of [{}, { [PERSONA_HEADER]: '' }, { [PERSONA_HEADER]: 'nobody' }, { authorization: 'Bearer x' }]) {
      expect(await auth.authenticate({ headers })).toBeNull();
    }
  });

  it('does not let a caller change the stored persona', async () => {
    const a = await auth.authenticate({ headers: { [PERSONA_HEADER]: 'bea-lin' } });
    a?.roles.push('admin');
    expect((await auth.authenticate({ headers: { [PERSONA_HEADER]: 'bea-lin' } }))?.roles).toEqual(['ba']);
  });
});
