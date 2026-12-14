import { describe, expect, it } from 'vitest';
import { INNOVATION_DEFINITION, REQUEST_TYPE_CATALOG } from '@intake/shared/definitions/seed/index';
import { MemoryItemTable } from '../../../test/fakes/memoryItemTable.ts';
import { SequenceIds, SteppedClock } from '../../../test/helpers/fakes.ts';
import { TableDefinitionRepository } from '../../adapters/table/repositories/TableDefinitionRepository.ts';
import { bootstrapDefinitions, SEED_ACTOR } from './bootstrap.ts';

const repo = (): { defs: TableDefinitionRepository; table: MemoryItemTable } => {
  const table = new MemoryItemTable();
  return { table, defs: new TableDefinitionRepository(table, new SteppedClock(), new SequenceIds('B')) };
};

describe('bootstrapDefinitions', () => {
  it('fills an empty store: the four catalog types, and Innovation published as version 1 by system:seed', async () => {
    const { defs, table } = repo();
    const r = await bootstrapDefinitions({ definitions: defs, store: defs });
    expect(r.catalogCreated).toEqual(REQUEST_TYPE_CATALOG.map((t) => t.id));
    expect(r.published).toEqual([{ typeId: 'innovation', version: 1 }]);
    const v1 = await table.get({ pk: 'DEF#innovation', sk: 'V#000001' });
    expect(v1).toMatchObject({ publishedBy: SEED_ACTOR, version: 1 });
    expect(await defs.getPublished('legal')).toBeNull();
  });

  it('is idempotent: the second run changes nothing and version stays 1', async () => {
    const { defs, table } = repo();
    await bootstrapDefinitions({ definitions: defs, store: defs });
    const snapshot = JSON.stringify(await table.query({ pk: 'DEF#innovation' }));
    const catalogBefore = JSON.stringify(await defs.listCatalog());
    const again = await bootstrapDefinitions({ definitions: defs, store: defs });
    expect(again).toEqual({ catalogCreated: [], published: [] });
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
    expect((await defs.listCatalog()).map((c) => c.publishedVersion)).toEqual([1, ...Array(8).fill(null)]);
  });
});
