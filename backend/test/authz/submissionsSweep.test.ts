// The route sweep, run over the submitter API: every route x every persona must match the matrix
// (401 without a person, 403 for the wrong person, 409 for the right person at the wrong stage).
import { describe, expect, it } from 'vitest';
import { MATRIX } from '@intake/shared/policy/matrix';
import { ROUTES } from '../../src/http/routes.registry.ts';
import { ROUTE_MANIFEST } from '../../src/http/routes.manifest.ts';
import { sweepRoutes } from './routeSweep.ts';
import { fixtures, setup } from './submissionFixtures.ts';

const SUBMISSION_ROUTES = ROUTE_MANIFEST.filter((e) => e.id.startsWith('submissions.'));

describe('route sweep: submitter API', () => {
  it('registers every submission route', () => {
    expect(SUBMISSION_ROUTES.map((e) => e.id).sort()).toEqual(
      ['byReference', 'create', 'get', 'history', 'listMine', 'saveAnswers', 'seen', 'transition'].map((n) => `submissions.${n}`).sort(),
    );
    for (const e of SUBMISSION_ROUTES) expect(MATRIX.some((r) => r.action === e.action), e.id).toBe(true);
  });

  it('every submission route behaves as the matrix says for every persona', async () => {
    expect(await sweepRoutes({ manifest: SUBMISSION_ROUTES, routes: ROUTES, setup, fixtures })).toEqual([]);
  });
});
