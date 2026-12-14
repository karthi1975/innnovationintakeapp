import { describe, expect, it } from 'vitest';
import { MemoryItemTable } from '../../test/fakes/memoryItemTable.ts';
import { SequenceIds, SteppedClock } from '../../test/helpers/fakes.ts';
import { TableDefinitionRepository } from '../adapters/table/repositories/TableDefinitionRepository.ts';
import { bootstrapDefinitions } from './admin/bootstrap.ts';
import { listTypes } from './types.ts';

const ctx = { oid: 'o', email: 'a@example.test', name: 'A', roles: [] };

describe('listTypes', () => {
  it('lists the nine types in order; only Innovation has a published version and can be started', async () => {
    const defs = new TableDefinitionRepository(new MemoryItemTable(), new SteppedClock(), new SequenceIds('T'));
    expect(await listTypes({ definitions: defs }, ctx)).toEqual({ items: [] });
    await bootstrapDefinitions({ definitions: defs, store: defs });
    const { items } = await listTypes({ definitions: defs }, ctx);
    expect(items.map((t) => [t.id, t.startable, t.publishedVersion])).toEqual([
      ['innovation', true, 1],
      ['security', false, null],
      ['compliance', false, null],
      ['legal', false, null],
      ['architecture', false, null],
      ['edw', false, null],
      ['applications', false, null],
      ['ai', false, null],
      ['projectManagement', false, null],
    ]);
    expect(items[0]).toMatchObject({ label: 'Innovation', referencePrefix: 'INN' });
  });
});
