import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { MATRIX } from '@intake/shared/policy/matrix';
import type { PolicyAction } from '@intake/shared/policy/matrix';
import { ok } from '../../src/http/responses.ts';
import { ROUTES } from '../../src/http/routes.registry.ts';
import { ROUTE_MANIFEST, type ManifestEntry } from '../../src/http/routes.manifest.ts';
import { defineRoute } from '../../src/http/types.ts';
import { sweepRoutes } from './routeSweep.ts';
import { attachmentsExpected } from './attachmentsFixtures.ts';
import { doorsExpected } from './doorsFixtures.ts';
import { staffExpected } from '../ai/staffSweepFixtures.ts';
import { fixtures, setup } from './submissionFixtures.ts';

/** The exact status of the conditional cells of the routes that name them. */
const expected = { ...doorsExpected, ...attachmentsExpected, ...staffExpected, 'audit.exports': { reviewerOwnDomain: 201 } };

describe('route sweep', () => {
  it('every manifest route behaves as the matrix says for every persona', async () => {
    expect(await sweepRoutes({ manifest: ROUTE_MANIFEST, routes: ROUTES, setup, fixtures, expected })).toEqual([]);
  });

  it('every manifest route has a matrix row, a route object and a Lambda entry beside its route file', () => {
    for (const e of ROUTE_MANIFEST) {
      expect(MATRIX.some((r) => r.action === e.action), `${e.id} matrix row`).toBe(true);
      expect(ROUTES.some((r) => r.id === e.id), `${e.id} route object`).toBe(true);
      expect(e.entry.endsWith('.lambda.ts'), `${e.id} entry`).toBe(true);
      const routeFile = e.entry.replace('.lambda.ts', '.ts');
      expect(existsSync(fileURLToPath(new URL(`../../src/${routeFile}`, import.meta.url))), `${e.id} route file ${routeFile}`).toBe(true);
    }
    expect(new Set(ROUTE_MANIFEST.map((e) => e.id)).size).toBe(ROUTE_MANIFEST.length);
    expect(new Set(ROUTE_MANIFEST.map((e) => `${e.method} ${e.path}`)).size).toBe(ROUTE_MANIFEST.length);
    expect(ROUTES.map((r) => r.id).sort()).toEqual(ROUTE_MANIFEST.map((e) => e.id).sort());
    for (const e of ROUTE_MANIFEST) expect(e.access).toBe(e.method === 'GET' ? 'read' : 'write');
  });

  it('the admin move-to-another-version route (D-28) exists and uses the matrix row `moveDefinitionVersion`', () => {
    // A matrix action the ARCH lists as a route must have a manifest entry. Only this one is pinned by name: the matrix
    // does not say which of its actions are routes (some are checks inside other routes, some belong to later slices),
    // so a general matrix -> route check would need a list invented here.
    const e = ROUTE_MANIFEST.find((x) => x.action === 'moveDefinitionVersion');
    expect(e).toMatchObject({ method: 'POST', path: '/api/admin/submissions/{id}/definition-upgrade', auth: ['admin'], authorize: 'usecase' });
  });

  it('FAILS on a seeded route whose action has no matrix row', async () => {
    const bad: ManifestEntry = { id: 'seeded.bad', method: 'GET', path: '/api/seeded', entry: 'functions/seeded/bad.lambda.ts', access: 'read', auth: 'any', action: 'noSuchAction' as PolicyAction, authorize: 'usecase' };
    const route = defineRoute({ id: 'seeded.bad', run: async () => ok({}) });
    const failures = await sweepRoutes({ manifest: [...ROUTE_MANIFEST, bad], routes: [...ROUTES, route], setup, fixtures, expected });
    expect(failures).toEqual(['seeded.bad: no matrix row for action "noSuchAction"']);
  });

  it('FAILS on a seeded route that lets the wrong persona in', async () => {
    // The matrix says only an admin may edit definitions, but this route checks nothing.
    const leaky: ManifestEntry = { id: 'seeded.leaky', method: 'GET', path: '/api/seeded', entry: 'functions/seeded/leaky.lambda.ts', access: 'read', auth: 'any', action: 'editDefinition', authorize: 'usecase' };
    const route = defineRoute({ id: 'seeded.leaky', run: async () => ok({ secret: true }) });
    const failures = await sweepRoutes({ manifest: [leaky], routes: [route] });
    expect(failures.some((f) => f.includes('seeded.leaky as submitterOwn') && f.includes('got 200'))).toBe(true);
    expect(failures.some((f) => f.includes('as ba'))).toBe(true);
    expect(failures.some((f) => f.includes('as admin'))).toBe(false);
  });

  it('PASSES the same route once the policy runs in the pipeline', async () => {
    const guarded: ManifestEntry = { id: 'seeded.ok', method: 'GET', path: '/api/seeded', entry: 'functions/seeded/ok.lambda.ts', access: 'read', auth: 'any', action: 'editDefinition', authorize: 'pipeline' };
    const route = defineRoute({ id: 'seeded.ok', run: async () => ok({}) });
    expect(await sweepRoutes({ manifest: [guarded], routes: [route] })).toEqual([]);
  });
});
