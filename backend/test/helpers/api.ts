// Calls a route through the real pipeline (`toHandler`) with a named test person, and returns the status and
// parsed JSON. Used by the submission API tests and the route sweep fixtures.
import type { AnswerValue } from '@intake/shared/definitions/types';
import type { AuthContext } from '@intake/shared/ports/models';
import { toHandler } from '../../src/http/compose.ts';
import { ROUTES } from '../../src/http/routes.registry.ts';
import { findManifestEntry } from '../../src/http/routes.manifest.ts';
import type { HandlerDeps } from '../../src/http/types.ts';
import { TEST_SPONSOR_ANSWER } from './deps.ts';

const person = (id: string, name: string, roles: string[]): AuthContext => ({ oid: `oid-${id}`, email: `${id}@example.test`, name, roles });

export const PEOPLE: Record<string, AuthContext> = {
  sam: person('sam', 'Sam Ortiz', ['submitter']),
  jamie: person('jamie', 'Jamie Doe', ['submitter']),
  bea: person('bea', 'Bea Lin', ['ba']),
  ada: person('ada', 'Ada Park', ['admin']),
  dana: person('dana', 'Dana Cho', ['domain:security']),
  lena: person('lena', 'Lena Fox', ['domain:legal']),
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export interface ApiResult<T = any> {
  status: number;
  body: T;
}

export interface CallOptions {
  params?: Record<string, string>;
  query?: Record<string, string>;
  body?: unknown;
}

export function apiFor(deps: HandlerDeps) {
  const handlers = new Map<string, ReturnType<typeof toHandler>>();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return async function call<T = any>(routeId: string, who: string | undefined, opts: CallOptions = {}): Promise<ApiResult<T>> {
    const entry = findManifestEntry(routeId);
    let handler = handlers.get(routeId);
    if (!handler) {
      const route = ROUTES.find((r) => r.id === routeId);
      if (!route) throw new Error(`no route ${routeId}`);
      handler = toHandler(route, deps, entry);
      handlers.set(routeId, handler);
    }
    const path = entry.path.replace(/\{(\w+)\}/g, (_m, k: string) => opts.params?.[k] ?? '');
    const result = await handler({
      httpMethod: entry.method,
      path,
      headers: who ? { 'x-test-user': who } : {},
      queryStringParameters: opts.query ?? {},
      pathParameters: opts.params ?? {},
      body: opts.body === undefined ? null : JSON.stringify(opts.body),
    });
    return { status: result.statusCode, body: JSON.parse(result.body) as T };
  };
}

/** Valid, synthetic answers for every required round 1 question. */
export const ROUND1_COMPLETE: Record<string, AnswerValue> = {
  'basics.title': 'Automated discharge reminders',
  'strat.problem': 'Patients miss follow-up visits because nobody reminds them the day before.',
  'basics.description': 'Send a text message to patients the day before their post-discharge appointment.',
  'basics.beneficiaries': 'Discharged patients and the clinic staff who call them.',
  'strat.sponsor': { ...TEST_SPONSOR_ANSWER },
  'basics.usesAI': false,
  'basics.involvesPHI': false,
};
