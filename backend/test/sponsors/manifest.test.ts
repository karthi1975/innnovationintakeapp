// The six sponsor rows of the manifest, exactly as ARCH-approved-sponsors 3.3 lists them.
import { describe, expect, it } from 'vitest';
import { ROUTE_MANIFEST } from '../../src/http/routes.manifest.ts';

describe('sponsor routes in the manifest', () => {
  it('match the design table: method, path, role gate, policy action', () => {
    const rows = ROUTE_MANIFEST.filter((e) => e.action === 'readSponsors' || e.action === 'manageSponsors').map((e) => [e.id, e.method, e.path, e.auth, e.action]);
    expect(rows).toEqual([
      ['sponsors.list', 'GET', '/api/sponsors', 'any', 'readSponsors'],
      ['admin.sponsors.list', 'GET', '/api/admin/sponsors', ['admin'], 'manageSponsors'],
      ['admin.sponsors.create', 'POST', '/api/admin/sponsors', ['admin'], 'manageSponsors'],
      ['admin.sponsors.update', 'PUT', '/api/admin/sponsors/{sponsorId}', ['admin'], 'manageSponsors'],
      ['admin.sponsors.history', 'GET', '/api/admin/sponsors/{sponsorId}/history', ['admin'], 'manageSponsors'],
      ['admin.settings.intakeContact', 'PUT', '/api/admin/settings/intake-contact', ['admin'], 'manageSponsors'],
    ]);
  });
});
