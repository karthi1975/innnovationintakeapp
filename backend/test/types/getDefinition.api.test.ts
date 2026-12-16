// GET /api/types/{typeId}/definitions/{version}: the browser renders the version a request is pinned to (D-28).
// Staff read the whole definition; everyone else reads only what a submitter can ever see.
import { beforeEach, describe, expect, it } from 'vitest';
import type { DefinitionResponse, SubmitterDefinition } from '@intake/shared/api/types';
import type { Definition } from '@intake/shared/definitions/types';
import { apiFor, PEOPLE } from '../helpers/api.ts';
import { buildTestDeps, type TestRuntime } from '../helpers/deps.ts';
import { bootstrapDefinitions, FRONT_DOOR_SEED } from '../../src/usecases/admin/bootstrap.ts';
import { DOOR_QUESTIONS } from '@intake/shared/definitions/seed/index';

let rt: TestRuntime;
let call: ReturnType<typeof apiFor>;
beforeEach(async () => {
  rt = await buildTestDeps({ people: PEOPLE });
  call = apiFor(rt.deps);
});

type Failure = { error: { code: string; fieldErrors?: Record<string, string[]> } };
const get = (who: string | undefined, typeId = 'innovation', version = '1') => call<DefinitionResponse & Failure>('types.getDefinition', who, { params: { typeId, version } });

describe('definition read route', () => {
  it('401 without a person', async () => {
    expect((await get(undefined)).status).toBe(401);
  });

  it('a BA, an admin and a domain reviewer get the whole published definition, as stored', async () => {
    const stored = (await rt.deps.definitions.getPublished('innovation', 1))!;
    for (const who of ['bea', 'ada', 'dana', 'lena']) {
      const r = await get(who);
      expect(r.status, who).toBe(200);
      expect(r.body).toMatchObject({ typeId: 'innovation', version: 1, audience: 'staff' });
      expect(r.body.definition).toEqual(JSON.parse(JSON.stringify(stored)));
    }
  });

  it('a submitter gets only the questions, sections and views a submitter can ever see, and the stage labels', async () => {
    for (const who of ['sam', 'jamie']) {
      const r = await get(who);
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ typeId: 'innovation', version: 1, audience: 'submitter' });
      const def = r.body.definition as SubmitterDefinition;
      expect(def.views.map((v) => v.id)).toEqual(['round1', 'infoResponse']);
      expect(def.questions.map((q) => q.id)).toContain('basics.aiPurpose');
      expect(def.stages.find((s) => s.id === 'triage')).toMatchObject({ label: 'With a business analyst' });
      expect(def.stages.length).toBeGreaterThan(5);
    }
  });

  it('a submitter cannot read staff-only parts: no routing rules, rubric, AI task settings, domains, transitions, staff questions or traceability notes', async () => {
    const stored = (await rt.deps.definitions.getPublished('innovation', 1))!;
    const r = await get('sam');
    const body = JSON.stringify(r.body);
    for (const key of ['routing', 'rubrics', 'aiTasks', 'domains', 'workflow', 'derivedFacts']) expect(r.body.definition, key).not.toHaveProperty(key);
    // Every staff-only question, view and section is absent, by id and by wording.
    const submitterViews = new Set(['round1', 'infoResponse']);
    const staffQuestions = stored.questions.filter((q) => !stored.views.filter((v) => submitterViews.has(v.id)).some((v) => v.questionIds.includes(q.id)));
    expect(staffQuestions.length).toBeGreaterThan(30);
    for (const q of staffQuestions) {
      expect(body.includes(`"${q.id}"`), q.id).toBe(false);
      expect(body.includes(q.label), q.label).toBe(false);
    }
    for (const v of stored.views.filter((x) => !submitterViews.has(x.id))) expect(body.includes(`"${v.id}"`), v.id).toBe(false);
    for (const rule of stored.routing.rules) expect(body.includes(`"domain":"${rule.domain}"`), rule.domain).toBe(false);
    for (const rubric of stored.rubrics) for (const c of rubric.criteria) expect(body.includes(c.guidance), c.id).toBe(false);
    expect(body).not.toContain('"source"');
    expect(body).not.toContain('whatHappensNext');
  });

  it('a person with no role at all (and a reviewer who does not own the request) still gets the submitter part', async () => {
    const people = { ...PEOPLE, nobody: { oid: 'oid-nobody', email: 'n@example.test', name: 'No Role', roles: [] } };
    const rt2 = await buildTestDeps({ people });
    const r = await apiFor(rt2.deps)<DefinitionResponse>('types.getDefinition', 'nobody', { params: { typeId: 'innovation', version: '1' } });
    expect(r.status).toBe(200);
    expect(r.body.audience).toBe('submitter');
  });

  it('serves each published version: an older version stays readable after a newer one is published', async () => {
    const base = (await rt.deps.definitions.getPublished('innovation', 1))!;
    const v2 = await rt.deps.definitionStore.publish('innovation', { ...base, version: 99 } as Definition, 1, 'second', 'ada');
    expect(v2).toBe(2);
    expect((await get('sam', 'innovation', '1')).body).toMatchObject({ version: 1 });
    expect((await get('sam', 'innovation', '2')).body).toMatchObject({ version: 2 });
    expect((await get('bea', 'innovation', '2')).body.definition).toMatchObject({ version: 2 });
  });

  it('404 for an unknown type, an unpublished version, and a type that has none published', async () => {
    expect((await get('sam', 'nope')).status).toBe(404);
    expect((await get('sam', 'innovation', '2')).status).toBe(404);
    expect((await get('bea', 'innovation', '2')).status).toBe(404);
    // The eight domain types are published on seed, so the unpublished type is one added to the catalog here.
    await rt.deps.definitionStore.putCatalogEntry({ id: 'facilities', label: 'Facilities', description: 'Not available yet.', referencePrefix: 'FAC', order: 10, publishedVersion: null, version: 1 }, null);
    expect((await get('sam', 'facilities', '1')).status).toBe(404);
    expect((await get('bea', 'facilities', '1')).status).toBe(404);
    const nope = await get('sam', 'innovation', '2');
    expect(nope.body.error).toMatchObject({ code: 'NOT_FOUND' });
  });

  it('400 for a version that is not a whole number of 1 or more', async () => {
    for (const bad of ['0', '-1', '1.5', 'abc', 'latest']) {
      const r = await get('sam', 'innovation', bad);
      expect(r.status, bad).toBe(400);
      expect(r.body.error.fieldErrors).toHaveProperty('version');
    }
  });
});

// B-1 (QA intelligent routing): a requester of the IT request reads only the questions they answer, the routing that explains
// the domains, and the domains' names. The IT domains' own questions are for the IT domains.
describe('IT request definition for a requester', () => {
  it('holds no door question, no door view, no door requirement and no internal setting, and keeps Part A and B, routing and the domains', async () => {
    await bootstrapDefinitions({ definitions: rt.definitions, store: rt.definitions }, FRONT_DOOR_SEED);
    const stored = (await rt.deps.definitions.getPublished('itRequest', 1))!;
    const r = await get('sam', 'itRequest');
    expect(r.status).toBe(200);
    expect(r.body.audience).toBe('submitter');
    const def = r.body.definition as SubmitterDefinition;
    const body = JSON.stringify(r.body);
    const doorViews = stored.views.filter((v) => v.id.startsWith('door.')).map((v) => v.id);
    expect(doorViews.length).toBeGreaterThan(0);
    for (const q of DOOR_QUESTIONS) expect(body.includes(`"${q.id}"`), q.id).toBe(false);
    for (const id of doorViews) expect(body.includes(`"${id}"`), id).toBe(false);
    expect(def.views.map((v) => v.id)).not.toContainEqual(expect.stringMatching(/^door\./));
    expect(def).not.toHaveProperty('doorRequirements');
    expect(body).not.toContain('"responsible"');
    expect(body).not.toContain('"blocks"');
    expect(def.questions.map((q) => q.id)).toEqual(expect.arrayContaining(['basics.title', 'strat.problem', 'route.usesAI', 'route.effort']));
    expect(def.routing?.rules.length).toBe(9);
    expect(def.domains).toHaveLength(9);
    expect(def.domains![0]).toEqual({ id: expect.any(String), label: expect.any(String) });
    expect(Object.keys(def.domains![0]!).sort()).toEqual(['id', 'label']);
  });

  // The similar-requests panel shows only when the definition the browser holds has a requests corpus
  // (frontend/src/components/similar/retrievalApplies.ts). Staff receive the definition whole.
  it('staff (coordinator, admin, a domain reviewer) receive the IT request with its retrieval block; the requester copy does not carry it', async () => {
    await bootstrapDefinitions({ definitions: rt.definitions, store: rt.definitions }, FRONT_DOOR_SEED);
    const stored = (await rt.deps.definitions.getPublished('itRequest', 1))!;
    expect(stored.retrieval?.corpora.some((c) => c.kind === 'requests')).toBe(true);
    for (const who of ['bea', 'ada', 'dana', 'lena']) {
      const r = await get(who, 'itRequest');
      expect(r.status, who).toBe(200);
      expect(r.body.audience, who).toBe('staff');
      const def = r.body.definition as Definition;
      expect(def.retrieval, who).toEqual(JSON.parse(JSON.stringify(stored.retrieval)));
      expect(def.retrieval?.corpora.some((c) => c.kind === 'requests'), who).toBe(true);
    }
    const mine = await get('sam', 'itRequest');
    expect(mine.body.audience).toBe('submitter');
    expect(mine.body.definition).not.toHaveProperty('retrieval');
    expect(JSON.stringify(mine.body)).not.toContain('"corpora"');
  });
});
