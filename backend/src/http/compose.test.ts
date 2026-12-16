import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ConflictError } from '@intake/shared/ports/errors';
import type { AuthContext } from '@intake/shared/ports/models';
import { buildTestDeps } from '../../test/helpers/deps.ts';
import { toHandler } from './compose.ts';
import { DomainError } from './domainError.ts';
import { ok } from './responses.ts';
import type { ManifestEntry } from './routes.manifest.ts';
import { defineRoute, type HttpEvent } from './types.ts';
import { MockAuthenticator, PERSONA_HEADER } from '../local/auth.ts';
import { PERSONAS as LOCAL_PERSONAS, PAST_REQUESTER } from '../local/personas.ts';

const person = (roles: string[]): AuthContext => ({ oid: `o-${roles.join('-')}`, email: 'p@example.test', name: 'P', roles });
const PEOPLE = { sub: person(['submitter']), ba: person(['ba']), admin: person(['admin']) };

const entry = (over: Partial<ManifestEntry> = {}): ManifestEntry => ({
  id: 'test.route',
  method: 'POST',
  path: '/api/test/{id}',
  entry: 'functions/test/route.lambda.ts',
  access: 'write',
  auth: 'any',
  action: 'me',
  authorize: 'usecase',
  ...over,
});
const event = (user: string | undefined, over: Partial<HttpEvent> = {}): HttpEvent => ({
  httpMethod: 'POST',
  path: '/api/test/1',
  headers: user ? { 'X-Test-User': user } : {},
  ...over,
});

const echo = defineRoute({
  id: 'test.route',
  schema: { params: z.object({ id: z.string() }), query: z.object({ n: z.coerce.number().int().optional() }), body: z.object({ name: z.string().min(1), qty: z.number() }) },
  run: async ({ actor, input }) => ok({ who: actor.oid, input }),
});

async function setup(route = echo, e = entry()) {
  const rt = await buildTestDeps({ people: PEOPLE });
  return { rt, call: toHandler(route, rt.deps, e) };
}
const json = (r: { body: string }): { error?: { code: string; message: string; fieldErrors?: Record<string, string[]>; currentVersion?: number; blockedBy?: string[] } } & Record<string, unknown> => JSON.parse(r.body);

describe('toHandler pipeline', () => {
  it('runs the route and returns 200 with parsed params, query and body', async () => {
    const { call } = await setup();
    const r = await call(event('sub', { body: JSON.stringify({ name: 'x', qty: 2 }), pathParameters: { id: '1' }, queryStringParameters: { n: '3' } }));
    expect(r.statusCode).toBe(200);
    expect(r.headers['content-type']).toContain('application/json');
    expect(json(r)).toEqual({ who: 'o-submitter', input: { params: { id: '1' }, query: { n: 3 }, body: { name: 'x', qty: 2 } } });
  });

  it('401 without a known caller, before anything else runs', async () => {
    const { call } = await setup();
    for (const user of [undefined, 'nobody']) {
      const r = await call(event(user, { body: 'not json' }));
      expect(r.statusCode).toBe(401);
      expect(json(r).error?.code).toBe('UNAUTHENTICATED');
    }
  });

  it('403 when the route gate lists other roles', async () => {
    const { call } = await setup(echo, entry({ auth: ['admin'] }));
    expect((await call(event('sub'))).statusCode).toBe(403);
    expect((await call(event('ba'))).statusCode).toBe(403);
    expect((await call(event('admin', { body: JSON.stringify({ name: 'x', qty: 1 }), pathParameters: { id: '1' } }))).statusCode).toBe(200);
  });

  it('403 from the shared policy for a pipeline-authorized action, a wrong role being 403 not 409', async () => {
    const { call } = await setup(echo, entry({ action: 'editDefinition', authorize: 'pipeline' }));
    for (const user of ['sub', 'ba']) {
      const r = await call(event(user));
      expect(r.statusCode).toBe(403);
      expect(json(r).error?.code).toBe('FORBIDDEN');
    }
    expect((await call(event('admin', { body: JSON.stringify({ name: 'x', qty: 1 }), pathParameters: { id: '1' } }))).statusCode).toBe(200);
  });

  it('400 with field errors for a bad body, query or params, and for invalid JSON', async () => {
    const { call } = await setup();
    const bad = await call(event('sub', { body: JSON.stringify({ name: '', qty: 'two' }), pathParameters: { id: '1' } }));
    expect(bad.statusCode).toBe(400);
    expect(Object.keys(json(bad).error?.fieldErrors ?? {}).sort()).toEqual(['name', 'qty']);
    const badQuery = await call(event('sub', { body: JSON.stringify({ name: 'x', qty: 1 }), pathParameters: { id: '1' }, queryStringParameters: { n: 'abc' } }));
    expect(Object.keys(json(badQuery).error?.fieldErrors ?? {})).toEqual(['n']);
    expect((await call(event('sub', { pathParameters: { id: '1' } }))).statusCode).toBe(400);
    const notJson = await call(event('sub', { body: '{oops', pathParameters: { id: '1' } }));
    expect(notJson.statusCode).toBe(400);
    expect(json(notJson).error?.message).toMatch(/not valid JSON/);
    expect((await call(event('sub', { body: JSON.stringify({ name: 'x', qty: 1 }) }))).statusCode).toBe(400);
  });

  it('maps DomainError and ConflictError to their responses', async () => {
    const throwing = (error: unknown) => defineRoute({ id: 'test.route', run: async () => { throw error; } });
    const cases: [unknown, number, string][] = [
      [new DomainError('NOT_FOUND', 'Nope'), 404, 'NOT_FOUND'],
      [new DomainError('WRONG_STAGE', 'Not now', { blockedBy: ['because'] }), 409, 'WRONG_STAGE'],
      [new DomainError('WRONG_ROLE', 'Not you'), 403, 'WRONG_ROLE'],
      [new DomainError('PAYLOAD_TOO_LARGE', 'Big'), 413, 'PAYLOAD_TOO_LARGE'],
      [new ConflictError('submission', 7), 409, 'CONFLICT'],
    ];
    for (const [error, status, code] of cases) {
      const { call } = await setup(throwing(error));
      const r = await call(event('sub'));
      expect([r.statusCode, json(r).error?.code]).toEqual([status, code]);
    }
    const { call } = await setup(throwing(new ConflictError('submission', 7)));
    expect(json(await call(event('sub'))).error?.currentVersion).toBe(7);
  });

  it.each(['sponsor', 'setting', 'submission', 'definition', 'attachment', 'aiJob', 'catalog'])('a DomainError conflict on "%s" is logged with that entity', async (entityName) => {
    const { call, rt } = await setup(defineRoute({ id: 'test.route', run: async () => { throw new DomainError('CONFLICT', 'Changed', { entity: entityName }); } }));
    expect((await call(event('sub'))).statusCode).toBe(409);
    expect(rt.logger.events.find((e) => e.event.kind === 'conflict')?.event).toEqual({ kind: 'conflict', route: 'test.route', entity: entityName });
  });

  it('500 for anything else, with a generic body; the log has the error class name only, never the message', async () => {
    const secret = 'ANSWER TEXT the person typed';
    const { call, rt } = await setup(defineRoute({ id: 'test.route', run: async () => { throw new TypeError(secret); } }));
    const r = await call(event('sub'));
    expect(r.statusCode).toBe(500);
    expect(r.body).not.toContain(secret);
    expect(json(r).error?.code).toBe('INTERNAL');
    expect(JSON.stringify(rt.logger.events)).not.toContain(secret);
    expect(rt.logger.events.find((e) => e.level === 'error')?.event).toEqual({ kind: 'error', route: 'test.route', code: 'INTERNAL', errName: 'TypeError' });
  });

  it('logs one metadata-only request event per call', async () => {
    const { call, rt } = await setup();
    await call(event('sub', { body: JSON.stringify({ name: 'secret-name', qty: 1 }), pathParameters: { id: '1' } }));
    const requests = rt.logger.events.filter((e) => e.event.kind === 'request');
    expect(requests).toHaveLength(1);
    expect(requests[0]?.event).toMatchObject({ kind: 'request', route: 'test.route', status: 200 });
    expect(JSON.stringify(rt.logger.events)).not.toContain('secret-name');
  });

  it('refuses to compose a route with a different manifest entry', async () => {
    const rt = await buildTestDeps({ people: PEOPLE });
    expect(() => toHandler(echo, rt.deps, entry({ id: 'other.route' }))).toThrow(/does not match/);
    expect(() => toHandler(echo, rt.deps)).toThrow(/not in the manifest/);
  });
});

describe('toHandler refuses the system actor at the edge (ADR-RA3)', () => {
  const sysPeople = { sys: { oid: 'system:ai', email: 's@example.test', name: 'AI assistant', roles: ['ba', 'admin'] } satisfies AuthContext, other: person(['system:x'].length ? ['admin'] : []), sys2: { ...person(['admin']), oid: 'system:anything' } };
  const read = defineRoute({ id: 'test.read', run: async () => ok({ ran: true }) });

  it('answers 401 on a write route and never runs it, even with staff roles', async () => {
    const rt = await buildTestDeps({ people: sysPeople });
    let ran = false;
    const route = defineRoute({ id: 'test.route', run: async () => { ran = true; return ok({}); } });
    const call = toHandler(route, rt.deps, entry());
    for (const user of ['sys', 'sys2']) {
      const r = await call(event(user));
      expect(r.statusCode, user).toBe(401);
    }
    expect(ran).toBe(false);
    expect((await call(event('other'))).statusCode).toBe(200);
  });

  it('answers 401 on a read route, before the role gate and the shared policy', async () => {
    const rt = await buildTestDeps({ people: sysPeople });
    const call = toHandler(read, rt.deps, entry({ id: 'test.read', method: 'GET', access: 'read', auth: ['admin'], authorize: 'pipeline' }));
    expect((await call(event('sys', { httpMethod: 'GET' }))).statusCode).toBe(401);
    expect((await call(event('other', { httpMethod: 'GET' }))).statusCode).toBe(200);
  });

  it('answers 401 when the local persona header leads to a system: oid, and no seeded persona has one', async () => {
    const rt = await buildTestDeps();
    const mock = new MockAuthenticator();
    const posing = { authenticate: async (req: Parameters<MockAuthenticator['authenticate']>[0]) => { const a = await mock.authenticate(req); return a ? { ...a, oid: 'system:ai' } : null; } };
    const hdr = { [PERSONA_HEADER]: 'sam-ortiz' };
    const real = toHandler(read, rt.deps, entry({ id: 'test.read', method: 'GET', access: 'read' }));
    const posed = toHandler(read, { ...rt.deps, authenticator: posing }, entry({ id: 'test.read', method: 'GET', access: 'read' }));
    expect((await real({ ...event(undefined), httpMethod: 'GET', headers: hdr })).statusCode).toBe(200);
    expect((await posed({ ...event(undefined), httpMethod: 'GET', headers: hdr })).statusCode).toBe(401);
    for (const p of [...LOCAL_PERSONAS, PAST_REQUESTER]) expect(p.auth.oid.startsWith('system:'), p.id).toBe(false);
  });
});
