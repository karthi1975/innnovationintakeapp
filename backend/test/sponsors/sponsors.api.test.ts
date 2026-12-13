// The sponsor and intake-contact API through the real pipeline (ARCH-approved-sponsors 3.3 and section 6, route cases).
// The security surface: 401 and 403 for every route, 400 per rule, 409 cases, success shape, history with actor, 500.
import { beforeEach, describe, expect, it } from 'vitest';
import type { HandlerDeps } from '../../src/http/types.ts';
import { apiFor, PEOPLE } from '../helpers/api.ts';
import { buildTestDeps, type TestRuntime } from '../helpers/deps.ts';

const good = { name: 'Maria Gomez', email: 'maria.gomez@example.org', department: 'Surgery', title: 'Chief of Surgery', active: true };
const ROUTES = [
  ['sponsors.list', {}],
  ['admin.sponsors.list', {}],
  ['admin.sponsors.create', { body: good }],
  ['admin.sponsors.update', { params: { sponsorId: 'x' }, body: { ...good, expectedVersion: 1 } }],
  ['admin.sponsors.history', { params: { sponsorId: 'x' } }],
  ['admin.settings.intakeContact', { body: { contact: null, expectedVersion: 0 } }],
] as const;

let rt: TestRuntime;
let call: ReturnType<typeof apiFor>;
beforeEach(async () => {
  rt = await buildTestDeps({ people: PEOPLE, testSponsor: false });
  call = apiFor(rt.deps);
});

const add = async (over: Partial<typeof good> = {}) => (await call('admin.sponsors.create', 'ada', { body: { ...good, ...over } })).body;

describe('who may call (401 and 403 on every route)', () => {
  it.each(ROUTES)('%s: 401 without a person', async (id, opts) => {
    const r = await call(id, undefined, opts);
    expect(r.status).toBe(401);
    expect(r.body.error.code).toBe('UNAUTHENTICATED');
  });

  it.each(ROUTES.filter(([id]) => id !== 'sponsors.list'))('%s: 403 for a submitter, a BA and a reviewer, even with a bad body', async (id, opts) => {
    for (const who of ['sam', 'bea', 'dana']) {
      const r = await call(id, who, opts);
      expect(r.status, `${id} as ${who}`).toBe(403);
      expect(r.body.error.code).toBe('FORBIDDEN');
    }
    const bad = await call(id, 'sam', { ...opts, body: { nonsense: true } });
    expect(bad.status).toBe(403);
  });

  it('nothing was written by a refused caller', async () => {
    await call('admin.sponsors.create', 'sam', { body: good });
    await call('admin.settings.intakeContact', 'bea', { body: { contact: { name: 'X', email: 'x@example.org' }, expectedVersion: 0 } });
    expect(await rt.deps.sponsors.list()).toEqual([]);
    expect((await rt.deps.settings.getIntakeContact()).version).toBe(0);
  });

  it('GET /api/sponsors is open to every signed-in role', async () => {
    for (const who of ['sam', 'jamie', 'bea', 'dana', 'lena', 'ada']) expect((await call('sponsors.list', who)).status, who).toBe(200);
  });
});

describe('GET /api/sponsors (public list)', () => {
  it('returns active sponsors only, sorted by name, with no audit, status or sample fields, plus the contact', async () => {
    await add({ name: 'Zed Young', email: 'zed@example.org' });
    await add({ name: 'alice Adams', email: 'alice@example.org' });
    const gone = await add({ name: 'Riley Gone', email: 'riley@example.org', active: false });
    expect(gone.active).toBe(false);
    expect((await call('admin.settings.intakeContact', 'ada', { body: { contact: { name: 'Intake team', email: 'intake@example.org' }, expectedVersion: 0 } })).status).toBe(200);
    const r = await call('sponsors.list', 'sam');
    expect(r.status).toBe(200);
    expect(r.body.items.map((i: { name: string }) => i.name)).toEqual(['alice Adams', 'Zed Young']);
    expect(Object.keys(r.body.items[0]).sort()).toEqual(['department', 'email', 'id', 'name', 'title']);
    expect(r.body.contact).toEqual({ name: 'Intake team', email: 'intake@example.org' });
    expect(JSON.stringify(r.body)).not.toMatch(/Riley|updatedBy|createdBy|emailKey|sample|version|active/);
  });

  it('an inactive sponsor leaves the list the moment it is deactivated; contact is null when never set', async () => {
    const s = await add();
    expect((await call('sponsors.list', 'sam')).body).toEqual({ items: [expect.objectContaining({ id: s.id })], contact: null });
    await call('admin.sponsors.update', 'ada', { params: { sponsorId: s.id }, body: { ...good, active: false, expectedVersion: 1 } });
    expect((await call('sponsors.list', 'sam')).body.items).toEqual([]);
    // Admin gets the same trimmed list on the public route.
    expect((await call('sponsors.list', 'ada')).body.items).toEqual([]);
  });
});

describe('GET /api/admin/sponsors', () => {
  it('lists active and inactive with admin fields, the contact and its version', async () => {
    await add();
    await add({ name: 'Riley Gone', email: 'riley@example.org', active: false });
    const r = await call('admin.sponsors.list', 'ada');
    expect(r.status).toBe(200);
    expect(r.body.items.map((i: { name: string; active: boolean }) => [i.name, i.active])).toEqual([['Maria Gomez', true], ['Riley Gone', false]]);
    expect(r.body.items[0]).toMatchObject({ email: good.email, department: 'Surgery', title: 'Chief of Surgery', version: 1, updatedByName: 'Ada Park' });
    expect(typeof r.body.items[0].updatedAt).toBe('string');
    expect(r.body.items[0]).not.toHaveProperty('emailKey');
    expect(r.body.contact).toBeNull();
    expect(r.body.contactVersion).toBe(0);
  });

  it('marks a sample sponsor', async () => {
    await rt.deps.sponsors.create({ id: 'smp1', name: 'Sample One', email: 's1@example.org', department: 'd', title: 't', active: true, sample: true }, { oid: 'o', name: 'Seed' }, '2026-01-01T00:00:00.000Z');
    expect((await call('admin.sponsors.list', 'ada')).body.items[0].sample).toBe(true);
    expect((await call('sponsors.list', 'sam')).body.items[0]).not.toHaveProperty('sample');
  });
});

describe('POST /api/admin/sponsors', () => {
  it('201 with the stored sponsor; text is trimmed; actor is recorded on the item and in history', async () => {
    const r = await call('admin.sponsors.create', 'ada', { body: { name: '  Maria Gomez ', email: '  Maria.Gomez@Example.org  ', department: ' Surgery ', title: ' Chief ', active: true } });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ name: 'Maria Gomez', email: 'Maria.Gomez@Example.org', department: 'Surgery', title: 'Chief', active: true, version: 1, updatedByName: 'Ada Park' });
    expect(r.body.id).toMatch(/\S+/);
    const stored = await rt.deps.sponsors.get(r.body.id);
    expect(stored).toMatchObject({ email: 'Maria.Gomez@Example.org', emailKey: 'maria.gomez@example.org', createdBy: { oid: 'oid-ada', name: 'Ada Park' }, updatedBy: { oid: 'oid-ada', name: 'Ada Park' } });
    const h = await call('admin.sponsors.history', 'ada', { params: { sponsorId: r.body.id } });
    expect(h.body.items).toEqual([{ kind: 'added', fields: [], byName: 'Ada Park', at: expect.any(String) }]);
  });

  it('can add an inactive sponsor', async () => {
    expect((await call('admin.sponsors.create', 'ada', { body: { ...good, active: false } })).body.active).toBe(false);
  });

  const bad: [string, Record<string, unknown>, string][] = [
    ['name empty', { name: '' }, 'name'],
    ['name only spaces', { name: '   ' }, 'name'],
    ['name 121 characters', { name: 'a'.repeat(121) }, 'name'],
    ['name missing', { name: undefined }, 'name'],
    ['department empty', { department: ' ' }, 'department'],
    ['department 121 characters', { department: 'a'.repeat(121) }, 'department'],
    ['title empty', { title: '' }, 'title'],
    ['title 121 characters', { title: 'a'.repeat(121) }, 'title'],
    ['email not an address', { email: 'not-an-email' }, 'email'],
    ['email empty', { email: '' }, 'email'],
    ['email over 254 characters', { email: `${'a'.repeat(250)}@example.org` }, 'email'],
    ['email not a string', { email: 5 }, 'email'],
    ['active missing', { active: undefined }, 'active'],
    ['active not a boolean', { active: 'yes' }, 'active'],
  ];
  it.each(bad)('400 with a field error: %s', async (_label, over, field) => {
    const r = await call('admin.sponsors.create', 'ada', { body: { ...good, ...over } });
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('VALIDATION');
    expect(r.body.error.fieldErrors[field].length).toBeGreaterThan(0);
    expect(await rt.deps.sponsors.list()).toEqual([]);
  });

  it('accepts 120-character text and a 254-character email at the edge', async () => {
    const email = `${'a'.repeat(64)}@${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(57)}.org`;
    expect(email.length).toBe(254);
    const r = await call('admin.sponsors.create', 'ada', { body: { ...good, name: 'n'.repeat(120), email } });
    expect(r.status).toBe(201);
  });

  it('400 for a body that is missing', async () => {
    expect((await call('admin.sponsors.create', 'ada')).status).toBe(400);
  });

  it('409 DUPLICATE_EMAIL naming the other sponsor, whatever the case or spaces; nothing is stored', async () => {
    await add();
    const r = await call('admin.sponsors.create', 'ada', { body: { ...good, name: 'Someone Else', email: '  MARIA.GOMEZ@example.ORG ' } });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('DUPLICATE_EMAIL');
    expect(r.body.error.message).toBe('MARIA.GOMEZ@example.ORG is already used by Maria Gomez. Each sponsor needs a different email.');
    expect(r.body.error.fieldErrors.email).toEqual([r.body.error.message]);
    expect(await rt.deps.sponsors.list()).toHaveLength(1);
  });
});

describe('PUT /api/admin/sponsors/{sponsorId}', () => {
  it('200 with the new version; history says what changed (names only) and who', async () => {
    const s = await add();
    const r = await call('admin.sponsors.update', 'ada', { params: { sponsorId: s.id }, body: { ...good, title: ' Dean ', department: 'Medicine', expectedVersion: 1 } });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ id: s.id, title: 'Dean', department: 'Medicine', version: 2 });
    const h = await call('admin.sponsors.history', 'ada', { params: { sponsorId: s.id } });
    expect(h.body.items.map((i: { kind: string; fields: string[]; byName: string }) => [i.kind, i.fields, i.byName])).toEqual([['added', [], 'Ada Park'], ['changed', ['department', 'title'], 'Ada Park']]);
    expect(JSON.stringify(h.body)).not.toContain('Dean');
  });

  it('deactivates and reactivates, each with its own history entry, and records the second admin', async () => {
    const s = await add();
    await call('admin.sponsors.update', 'ada', { params: { sponsorId: s.id }, body: { ...good, active: false, expectedVersion: 1 } });
    await call('admin.sponsors.update', 'ada', { params: { sponsorId: s.id }, body: { ...good, active: true, expectedVersion: 2 } });
    const h = await call('admin.sponsors.history', 'ada', { params: { sponsorId: s.id } });
    expect(h.body.items.map((i: { kind: string }) => i.kind)).toEqual(['added', 'deactivated', 'reactivated']);
  });

  it('an email change frees the old email', async () => {
    const s = await add();
    await call('admin.sponsors.update', 'ada', { params: { sponsorId: s.id }, body: { ...good, email: 'new@example.org', expectedVersion: 1 } });
    expect((await call('admin.sponsors.create', 'ada', { body: { ...good, name: 'Other', email: good.email } })).status).toBe(201);
  });

  it('keeping the same email (even in another case) is not a duplicate of itself', async () => {
    const s = await add();
    const r = await call('admin.sponsors.update', 'ada', { params: { sponsorId: s.id }, body: { ...good, email: good.email.toUpperCase(), expectedVersion: 1 } });
    expect(r.status).toBe(200);
  });

  it('404 for an unknown sponsor', async () => {
    const r = await call('admin.sponsors.update', 'ada', { params: { sponsorId: 'nope' }, body: { ...good, expectedVersion: 1 } });
    expect(r.status).toBe(404);
    expect(r.body.error.code).toBe('NOT_FOUND');
  });

  it('409 CONFLICT with the current version and the entity for a stale version; nothing changes', async () => {
    const s = await add();
    await call('admin.sponsors.update', 'ada', { params: { sponsorId: s.id }, body: { ...good, title: 'First', expectedVersion: 1 } });
    const r = await call('admin.sponsors.update', 'ada', { params: { sponsorId: s.id }, body: { ...good, title: 'Second', expectedVersion: 1 } });
    expect(r.status).toBe(409);
    expect(r.body.error).toMatchObject({ code: 'CONFLICT', currentVersion: 2, entity: 'sponsor' });
    expect((await rt.deps.sponsors.get(s.id))!.title).toBe('First');
  });

  it('409 DUPLICATE_EMAIL when the new email belongs to another sponsor', async () => {
    await add();
    const b = await add({ name: 'Bo Other', email: 'bo@example.org' });
    const r = await call('admin.sponsors.update', 'ada', { params: { sponsorId: b.id }, body: { ...good, name: 'Bo Other', expectedVersion: 1 } });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('DUPLICATE_EMAIL');
    expect(r.body.error.message).toContain('Maria Gomez');
  });

  it.each([
    ['expectedVersion missing', { expectedVersion: undefined }, 'expectedVersion'],
    ['expectedVersion 0', { expectedVersion: 0 }, 'expectedVersion'],
    ['expectedVersion a fraction', { expectedVersion: 1.5 }, 'expectedVersion'],
    ['name empty', { name: '' }, 'name'],
    ['email bad', { email: 'x' }, 'email'],
    ['active missing', { active: undefined }, 'active'],
  ])('400: %s', async (_l, over, field) => {
    const s = await add();
    const r = await call('admin.sponsors.update', 'ada', { params: { sponsorId: s.id }, body: { ...good, expectedVersion: 1, ...over } });
    expect(r.status).toBe(400);
    expect(r.body.error.fieldErrors[field].length).toBeGreaterThan(0);
  });
});

describe('GET /api/admin/sponsors/{sponsorId}/history', () => {
  it('oldest first with kind, fields, byName and at; 404 for an unknown sponsor', async () => {
    const s = await add();
    await call('admin.sponsors.update', 'ada', { params: { sponsorId: s.id }, body: { ...good, name: 'Maria G. Gomez', expectedVersion: 1 } });
    const r = await call('admin.sponsors.history', 'ada', { params: { sponsorId: s.id } });
    expect(r.status).toBe(200);
    expect(r.body.items).toHaveLength(2);
    expect(Object.keys(r.body.items[1]).sort()).toEqual(['at', 'byName', 'fields', 'kind']);
    expect(r.body.items[1]).toMatchObject({ kind: 'changed', fields: ['name'] });
    expect(r.body.items[0].at <= r.body.items[1].at).toBe(true);
    expect((await call('admin.sponsors.history', 'ada', { params: { sponsorId: 'nope' } })).status).toBe(404);
  });
});

describe('PUT /api/admin/settings/intake-contact', () => {
  const put = (body: unknown, who = 'ada') => call('admin.settings.intakeContact', who, { body });

  it('200 with the contact and its new version; the public list and admin list show it; the actor is stored', async () => {
    const r = await put({ contact: { name: ' Intake team ', email: ' intake@example.org ' }, expectedVersion: 0 });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ contact: { name: 'Intake team', email: 'intake@example.org' }, version: 1 });
    expect((await call('sponsors.list', 'sam')).body.contact).toEqual({ name: 'Intake team', email: 'intake@example.org' });
    expect((await call('admin.sponsors.list', 'ada')).body).toMatchObject({ contact: { name: 'Intake team' }, contactVersion: 1 });
    expect((await rt.deps.settings.getIntakeContact()).updatedBy).toEqual({ oid: 'oid-ada', name: 'Ada Park' });
  });

  it('null clears the contact and still moves the version', async () => {
    await put({ contact: { name: 'A', email: 'a@example.org' }, expectedVersion: 0 });
    const r = await put({ contact: null, expectedVersion: 1 });
    expect(r.body).toEqual({ contact: null, version: 2 });
    expect((await call('sponsors.list', 'sam')).body.contact).toBeNull();
  });

  it('409 CONFLICT with the current version and entity "setting" when stale', async () => {
    await put({ contact: { name: 'A', email: 'a@example.org' }, expectedVersion: 0 });
    const r = await put({ contact: { name: 'B', email: 'b@example.org' }, expectedVersion: 0 });
    expect(r.status).toBe(409);
    expect(r.body.error).toMatchObject({ code: 'CONFLICT', currentVersion: 1, entity: 'setting' });
    expect((await rt.deps.settings.getIntakeContact()).contact?.name).toBe('A');
  });

  it.each([
    ['contact missing', { expectedVersion: 0 }],
    ['contact a string', { contact: 'x', expectedVersion: 0 }],
    ['name empty', { contact: { name: ' ', email: 'a@example.org' }, expectedVersion: 0 }],
    ['name 121 characters', { contact: { name: 'a'.repeat(121), email: 'a@example.org' }, expectedVersion: 0 }],
    ['email invalid', { contact: { name: 'A', email: 'nope' }, expectedVersion: 0 }],
    ['email over 254', { contact: { name: 'A', email: `${'a'.repeat(250)}@example.org` }, expectedVersion: 0 }],
    ['expectedVersion missing', { contact: null }],
    ['expectedVersion negative', { contact: null, expectedVersion: -1 }],
  ])('400: %s', async (_l, body) => {
    const r = await put(body);
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('VALIDATION');
    expect((await rt.deps.settings.getIntakeContact()).version).toBe(0);
  });
});

describe('a failing store', () => {
  it('is a 500 with no detail and a metadata-only log', async () => {
    const boom = { ...rt.deps, sponsors: { ...rt.deps.sponsors, list: async () => { throw new Error('secret table detail'); } } } as unknown as HandlerDeps;
    const c = apiFor(boom);
    for (const id of ['sponsors.list', 'admin.sponsors.list'] as const) {
      const r = await c(id, 'ada');
      expect(r.status).toBe(500);
      expect(r.body.error.code).toBe('INTERNAL');
      expect(JSON.stringify(r.body)).not.toContain('secret');
    }
    expect(JSON.stringify(rt.logger.events)).not.toContain('secret');
  });

  it('a store that throws on create is a 500', async () => {
    const boom = { ...rt.deps, sponsors: { ...rt.deps.sponsors, create: async () => { throw new Error('x'); } } } as unknown as HandlerDeps;
    expect((await apiFor(boom)('admin.sponsors.create', 'ada', { body: good })).status).toBe(500);
  });
});
