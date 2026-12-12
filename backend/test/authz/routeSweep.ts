// The route sweep (ARCH "Authorization"): every manifest route x every persona, outcomes read from the
// matrix in shared/src/policy/matrix.ts. A route without a matrix row fails. Later tasks supply fixtures
// for routes that need a record (a submission id, a body).
import { MATRIX, PERSONAS, type Persona } from '@intake/shared/policy/matrix';
import type { AuthContext } from '@intake/shared/ports/models';
import { toHandler } from '../../src/http/compose.ts';
import type { ManifestEntry } from '../../src/http/routes.manifest.ts';
import type { HttpEvent, Route } from '../../src/http/types.ts';
import { buildTestDeps, type TestRuntime } from '../helpers/deps.ts';

const person = (id: string, roles: string[]): AuthContext => ({ oid: `sweep-${id}`, email: `${id}@example.test`, name: id, roles });

/** One caller per matrix persona. `unauthenticated` is "no header". */
export const SWEEP_PEOPLE: Record<Exclude<Persona, 'unauthenticated'>, AuthContext> = {
  submitterOwn: person('submitterOwn', ['submitter']),
  submitterOther: person('submitterOther', ['submitter']),
  ba: person('ba', ['ba']),
  reviewerOwnDomain: person('reviewerOwnDomain', ['domain:security']),
  reviewerOtherDomain: person('reviewerOtherDomain', ['domain:legal']),
  admin: person('admin', ['admin']),
};

/** Per-route request pieces for a persona. `world` is whatever `setup` returned (records the routes need). */
export type Fixtures<W = undefined> = Record<string, (persona: Persona, world: W) => Partial<HttpEvent>>;

export interface SweepInput<W = undefined> {
  manifest: readonly ManifestEntry[];
  routes: readonly Route[];
  /** Creates the records the fixtures point at, once, in the sweep's own in-memory store. */
  setup?: (rt: TestRuntime) => Promise<W>;
  fixtures?: Fixtures<W>;
  /**
   * The exact status of the matrix's conditional cells, per route and persona. A route listed here must name every one of its
   * conditional cells, and each must match exactly; a route not listed keeps the loose reading (2xx or 409).
   */
  expected?: Record<string, Partial<Record<Persona, number>>>;
}

/** Returns one message per failure; an empty list means every route behaves as the matrix says. */
export async function sweepRoutes<W = undefined>({ manifest, routes, setup, fixtures = {}, expected = {} }: SweepInput<W>): Promise<string[]> {
  const failures: string[] = [];
  const rt = await buildTestDeps({ people: SWEEP_PEOPLE });
  const world = (setup ? await setup(rt) : undefined) as W;
  for (const entry of manifest) {
    const row = MATRIX.find((r) => r.action === entry.action);
    if (!row) {
      failures.push(`${entry.id}: no matrix row for action "${entry.action}"`);
      continue;
    }
    const route = routes.find((r) => r.id === entry.id);
    if (!route) {
      failures.push(`${entry.id}: no route object`);
      continue;
    }
    const call = toHandler(route, rt.deps, entry);
    for (const persona of PERSONAS) {
      const cell = row.cells[persona];
      if (cell.v === 'na') continue;
      const extra = fixtures[entry.id]?.(persona, world) ?? {};
      const event: HttpEvent = {
        httpMethod: entry.method,
        path: entry.path,
        headers: persona === 'unauthenticated' ? {} : { 'x-test-user': persona },
        queryStringParameters: {},
        pathParameters: {},
        body: null,
        ...extra,
      };
      const { statusCode } = await call(event);
      const okStatus = statusCode >= 200 && statusCode < 300;
      const exact = cell.when ? expected[entry.id]?.[persona] : undefined;
      if (cell.when && expected[entry.id] !== undefined && exact === undefined) {
        failures.push(`${entry.id} as ${persona}: conditional cell (${cell.when}) has no expected status, got ${statusCode}`);
        continue;
      }
      const passes =
        cell.v === 'unauthenticated'
          ? statusCode === 401
          : cell.v === 'forbidden'
            ? statusCode === 403
            : exact !== undefined
              ? statusCode === exact
              : cell.when
                ? okStatus || statusCode === 409
                : okStatus;
      if (!passes) failures.push(`${entry.id} as ${persona}: matrix says ${cell.v}${cell.when ? ` (${cell.when})` : ''}, got ${statusCode}${exact !== undefined ? `, expected exactly ${exact}` : ''}`);
    }
  }
  return failures;
}
