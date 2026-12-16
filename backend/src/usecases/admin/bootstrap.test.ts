import { describe, expect, it } from 'vitest';
import { DOMAIN_TYPE_DEFINITIONS, INNOVATION_DEFINITION, IT_REQUEST_DEFINITION, IT_REQUEST_TYPE, PUBLISH_ON_SEED, REQUEST_TYPE_CATALOG } from '@intake/shared/definitions/seed/index';
import { MemoryItemTable } from '../../../test/fakes/memoryItemTable.ts';
import { SequenceIds, SteppedClock } from '../../../test/helpers/fakes.ts';
import { TableDefinitionRepository } from '../../adapters/table/repositories/TableDefinitionRepository.ts';
import { bootstrapDefinitions, DEFAULT_SEED, FRONT_DOOR_AI_SEED, FRONT_DOOR_CHECKS_AI_SEED, frontDoorSeed, FRONT_DOOR_SEED, SEED_ACTOR } from './bootstrap.ts';

const repo = (): { defs: TableDefinitionRepository; table: MemoryItemTable } => {
  const table = new MemoryItemTable();
  return { table, defs: new TableDefinitionRepository(table, new SteppedClock(), new SequenceIds('B')) };
};

describe('bootstrapDefinitions', () => {
  it('fills an empty store: every catalog type, and Innovation and each PUBLISH_ON_SEED type published as version 1 by system:seed', async () => {
    const { defs, table } = repo();
    const r = await bootstrapDefinitions({ definitions: defs, store: defs });
    expect(r.catalogCreated).toEqual(REQUEST_TYPE_CATALOG.map((t) => t.id));
    expect(r.published).toEqual([{ typeId: 'innovation', version: 1 }, ...PUBLISH_ON_SEED.map((typeId) => ({ typeId, version: 1 }))]);
    const v1 = await table.get({ pk: 'DEF#innovation', sk: 'V#000001' });
    expect(v1).toMatchObject({ publishedBy: SEED_ACTOR, version: 1 });
    for (const typeId of PUBLISH_ON_SEED) {
      expect(await table.get({ pk: `DEF#${typeId}`, sk: 'V#000001' })).toMatchObject({ publishedBy: SEED_ACTOR, version: 1 });
      expect((await defs.getPublished(typeId))?.typeId).toBe(typeId);
    }
  });

  it('a type that is not in PUBLISH_ON_SEED stays unpublished', async () => {
    const { defs } = repo();
    const kept = DOMAIN_TYPE_DEFINITIONS.filter((d) => d.typeId !== 'legal');
    await bootstrapDefinitions(
      { definitions: defs, store: defs },
      { catalog: REQUEST_TYPE_CATALOG, definitions: Object.fromEntries(kept.map((d) => [d.typeId, d])) },
    );
    expect(await defs.getPublished('legal')).toBeNull();
    expect((await defs.getCatalogEntry('legal'))?.publishedVersion).toBeNull();
    expect((await defs.getCatalogEntry('edw'))?.publishedVersion).toBe(1);
  });

  it('is idempotent: the second run changes nothing and version stays 1', async () => {
    const { defs, table } = repo();
    await bootstrapDefinitions({ definitions: defs, store: defs });
    const snapshot = JSON.stringify(await table.query({ pk: 'DEF#innovation' }));
    const catalogBefore = JSON.stringify(await defs.listCatalog());
    const again = await bootstrapDefinitions({ definitions: defs, store: defs });
    const allBefore = JSON.stringify(await Promise.all(PUBLISH_ON_SEED.map((t) => defs.getPublished(t))));
    expect(again).toEqual({ catalogCreated: [], published: [] });
    expect(JSON.stringify(await Promise.all(PUBLISH_ON_SEED.map((t) => defs.getPublished(t))))).toBe(allBefore);
    expect(JSON.stringify(await table.query({ pk: 'DEF#innovation' }))).toBe(snapshot);
    expect(JSON.stringify(await defs.listCatalog())).toBe(catalogBefore);
    expect(await defs.listVersions('innovation')).toEqual([1]);
  });

  it('never overwrites a published version or an edited catalog entry', async () => {
    const { defs } = repo();
    await bootstrapDefinitions({ definitions: defs, store: defs });
    const entry = (await defs.getCatalogEntry('legal'))!;
    await defs.putCatalogEntry({ ...entry, label: 'Renamed by an admin' }, entry.version);
    await bootstrapDefinitions({ definitions: defs, store: defs });
    expect((await defs.getCatalogEntry('legal'))?.label).toBe('Renamed by an admin');
  });

  it('refuses to publish a seed that fails the linter, and publishes nothing', async () => {
    const { defs } = repo();
    const broken = { ...INNOVATION_DEFINITION, workflow: { ...INNOVATION_DEFINITION.workflow, initial: 'nowhere' } };
    await expect(
      bootstrapDefinitions({ definitions: defs, store: defs }, { catalog: REQUEST_TYPE_CATALOG, definitions: { innovation: broken } }),
    ).rejects.toThrow(/linter/);
    expect(await defs.getPublished('innovation')).toBeNull();
    expect(await defs.listVersions('innovation')).toEqual([]);
  });

  it('two overlapping runs end in the same state', async () => {
    const { defs } = repo();
    await Promise.all([bootstrapDefinitions({ definitions: defs, store: defs }), bootstrapDefinitions({ definitions: defs, store: defs })]);
    expect(await defs.listVersions('innovation')).toEqual([1]);
    expect((await defs.listCatalog()).map((c) => c.publishedVersion)).toEqual(Array(9).fill(1));
  });
});

describe('FRONT_DOOR_SEED', () => {
  it('on an empty store creates exactly one catalog entry and publishes itRequest version 1 by system:seed', async () => {
    const { defs, table } = repo();
    const r = await bootstrapDefinitions({ definitions: defs, store: defs }, FRONT_DOOR_SEED);
    expect(r).toEqual({ catalogCreated: ['itRequest'], published: [{ typeId: 'itRequest', version: 1 }] });
    expect((await defs.listCatalog()).map((c) => c.id)).toEqual(['itRequest']);
    expect(await table.get({ pk: 'DEF#itRequest', sk: 'V#000001' })).toMatchObject({ publishedBy: SEED_ACTOR, version: 1 });
    expect(await defs.listVersions('itRequest')).toEqual([1]);
    const entry = await defs.getCatalogEntry('itRequest');
    expect(entry).toMatchObject({ id: 'itRequest', label: 'IT request', referencePrefix: 'ITR', publishedVersion: 1 });
    expect((await defs.getPublished('itRequest'))?.typeId).toBe('itRequest');
    expect(await defs.getCatalogEntry('innovation')).toBeNull();
  });

  it('is idempotent', async () => {
    const { defs } = repo();
    await bootstrapDefinitions({ definitions: defs, store: defs }, FRONT_DOOR_SEED);
    expect(await bootstrapDefinitions({ definitions: defs, store: defs }, FRONT_DOOR_SEED)).toEqual({ catalogCreated: [], published: [] });
    expect(await defs.listVersions('itRequest')).toEqual([1]);
  });

  it('is made of the IT request type and definition only, and leaves DEFAULT_SEED as it was', () => {
    expect(FRONT_DOOR_SEED.catalog).toEqual([IT_REQUEST_TYPE]);
    expect(Object.keys(FRONT_DOOR_SEED.definitions)).toEqual(['itRequest']);
    expect(FRONT_DOOR_SEED.definitions['itRequest']).toBe(IT_REQUEST_DEFINITION);
    expect(DEFAULT_SEED.catalog).toBe(REQUEST_TYPE_CATALOG);
    expect(DEFAULT_SEED.catalog).toHaveLength(9);
    expect(Object.keys(DEFAULT_SEED.definitions).sort()).toEqual(['innovation', ...PUBLISH_ON_SEED].sort());
    expect(DEFAULT_SEED.definitions['innovation']).toBe(INNOVATION_DEFINITION);
  });
});

describe('FRONT_DOOR_AI_SEED', () => {
  it('publishes itRequest version 1 with the prefill task and the ai settings on Part B', async () => {
    const { defs } = repo();
    const r = await bootstrapDefinitions({ definitions: defs, store: defs }, FRONT_DOOR_AI_SEED);
    expect(r).toEqual({ catalogCreated: ['itRequest'], published: [{ typeId: 'itRequest', version: 1 }] });
    const published = await defs.getPublished('itRequest');
    expect(published?.aiTasks.map((t) => t.kind)).toEqual(['prefill']);
    expect(published?.questions.find((q) => q.id === 'route.usesAI')?.ai).toMatchObject({ whenNotStated: 'unsure' });
  });

  it('leaves FRONT_DOOR_SEED without AI', () => {
    expect(FRONT_DOOR_SEED.definitions['itRequest']?.aiTasks).toEqual([]);
    expect(Object.keys(FRONT_DOOR_AI_SEED.definitions)).toEqual(['itRequest']);
  });
});

describe('FRONT_DOOR_CHECKS_AI_SEED', () => {
  it('publishes itRequest version 1 with a prefill task that only raises checks, and no suggested-answer settings', async () => {
    const { defs } = repo();
    const r = await bootstrapDefinitions({ definitions: defs, store: defs }, FRONT_DOOR_CHECKS_AI_SEED);
    expect(r).toEqual({ catalogCreated: ['itRequest'], published: [{ typeId: 'itRequest', version: 1 }] });
    const published = await defs.getPublished('itRequest');
    expect(published?.aiTasks).toMatchObject([{ kind: 'prefill', output: 'checks', stages: ['draft'] }]);
    expect(published?.questions.some((q) => q.ai?.whenNotStated !== undefined)).toBe(false);
    expect(published?.questions.find((q) => q.id === 'route.usesAI')?.ai).toEqual({ negativeOptions: ['no'] });
  });

  it('leaves the default seed and the suggested-answers seed as they were', () => {
    expect(FRONT_DOOR_SEED.definitions['itRequest']?.aiTasks).toEqual([]);
    expect(FRONT_DOOR_AI_SEED.definitions['itRequest']?.aiTasks[0]).not.toHaveProperty('output');
  });
});

describe('frontDoorSeed: the AI layers compose', () => {
  it('with nothing on it is FRONT_DOOR_SEED, and the old seeds are the same definitions', () => {
    expect(frontDoorSeed()).toBe(FRONT_DOOR_SEED);
    expect(frontDoorSeed({ ai: false, checksAi: false, brief: false, insights: false })).toBe(FRONT_DOOR_SEED);
    expect(frontDoorSeed({ insights: true }).definitions['itRequest']?.aiTasks.map((t) => t.kind)).toEqual(['committeeSummary']);
    expect(frontDoorSeed({ ai: true }).definitions['itRequest']).toBe(FRONT_DOOR_AI_SEED.definitions['itRequest']);
    expect(frontDoorSeed({ checksAi: true }).definitions['itRequest']).toBe(FRONT_DOOR_CHECKS_AI_SEED.definitions['itRequest']);
  });

  it.each([
    ['brief', { brief: true }, ['doorDraft']],
    ['AI and brief', { ai: true, brief: true }, ['prefill', 'doorDraft']],
    ['checks and brief', { checksAi: true, brief: true }, ['prefill', 'doorDraft']],
  ] as const)('%s: publishes itRequest version 1 with its tasks, past the publish lint', async (_name, options, kinds) => {
    const { defs } = repo();
    const r = await bootstrapDefinitions({ definitions: defs, store: defs }, frontDoorSeed(options));
    expect(r).toEqual({ catalogCreated: ['itRequest'], published: [{ typeId: 'itRequest', version: 1 }] });
    const published = await defs.getPublished('itRequest');
    expect([...new Set(published?.aiTasks.map((t) => t.kind))]).toEqual(kinds);
    expect(published?.aiTasks.filter((t) => t.kind === 'doorDraft' && t.version === 2 && t.retrieval?.corpusId === 'requests')).toHaveLength(9);
  });
});
