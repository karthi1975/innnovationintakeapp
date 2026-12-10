import { describe, expect, it } from 'vitest';
import { getMe } from './me.ts';

const capabilities = { scoringAvailable: true, attachmentsAvailable: false, phiWarning: true };

describe('getMe', () => {
  it('returns the person, their roles, the domains from domain roles, and the capabilities', () => {
    const me = getMe({ capabilities }, { oid: 'o', email: 'a@example.test', name: 'A', department: 'D', roles: ['ba', 'domain:security', 'domain:legal'] });
    expect(me).toEqual({ oid: 'o', email: 'a@example.test', name: 'A', department: 'D', roles: ['ba', 'domain:security', 'domain:legal'], domains: ['security', 'legal'], capabilities });
  });
  it('leaves department out when there is none, and does not alias the caller arrays', () => {
    const roles = ['submitter'];
    const me = getMe({ capabilities }, { oid: 'o', email: 'a@example.test', name: 'A', roles });
    expect('department' in me).toBe(false);
    expect(me.roles).not.toBe(roles);
    expect(me.domains).toEqual([]);
  });
});
