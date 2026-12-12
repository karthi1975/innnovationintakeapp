// The route sweep over the admin API (T15): every route x every persona must match the matrix row `editDefinition`
// (401 without a person, 403 for every role but admin, 2xx for an admin). Routes run in manifest order against one
// store, so the fixtures follow the draft's revision the way an editor would.
import { describe, expect, it } from 'vitest';
import { MATRIX, PERSONAS } from '@intake/shared/policy/matrix';
import { ROUTES } from '../../src/http/routes.registry.ts';
import { ROUTE_MANIFEST } from '../../src/http/routes.manifest.ts';
import { adminFixtures, type AdminSweepWorld } from './adminFixtures.ts';
import { sweepRoutes } from './routeSweep.ts';

// The definition editor routes. `admin.submissions.upgrade` (D-28) has its own matrix row and runs in the route sweep.
const ADMIN_ROUTES = ROUTE_MANIFEST.filter((e) => e.id.startsWith('admin.') && e.action === 'editDefinition');
describe('route sweep: admin API', () => {
  it('registers every admin route against the editDefinition row', () => {
    expect(ADMIN_ROUTES).toHaveLength(14);
    for (const e of ADMIN_ROUTES) {
      expect(e.action, e.id).toBe('editDefinition');
      expect(e.auth, e.id).toEqual(['admin']);
      expect(MATRIX.some((r) => r.action === e.action), e.id).toBe(true);
    }
    const row = MATRIX.find((r) => r.action === 'editDefinition')!;
    expect(PERSONAS.filter((p) => row.cells[p].v === 'allow')).toEqual(['admin']);
  });

  it('every admin route: 401 with no person, 403 for every non-admin persona, success for an admin', async () => {
    const failures = await sweepRoutes<AdminSweepWorld>({ manifest: ADMIN_ROUTES, routes: ROUTES, setup: async () => ({ revision: 1 }), fixtures: adminFixtures });
    expect(failures).toEqual([]);
  });
});
