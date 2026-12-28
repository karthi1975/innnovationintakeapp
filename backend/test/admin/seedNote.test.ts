// The note of the version the app came with is written for a reader, also where it was stored with the old words.
import { describe, expect, it } from 'vitest';
import { getVersion, listVersions } from '../../src/usecases/admin/index.ts';
import { SEED_ACTOR, SEED_NOTES } from '../../src/usecases/admin/bootstrap.ts';
import type { AdminDeps } from '../../src/usecases/admin/deps.ts';

const ada = { oid: 'ada', email: 'a@example.test', name: 'Ada Park', roles: ['admin' as const] };
const deps = (notes: string, publishedBy = SEED_ACTOR) =>
  ({
    definitionStore: { listVersionRecords: async () => [{ version: 1, publishedBy, publishedAt: '2026-01-01T00:00:00.000Z', notes }] },
    definitions: { getCatalogEntry: async () => ({ id: 't' }), getPublished: async () => ({ typeId: 't' }) },
  }) as unknown as AdminDeps;

describe('the note of the first version', () => {
  it('says nothing of a "seed"', () => expect(SEED_NOTES).not.toMatch(/seed/i));
  it('an old stored note reads the same in the list and on the version page', async () => {
    const old = deps('Initial version from the seed.');
    expect((await listVersions(old, ada, 't')).items[0]!.notes).toBe(SEED_NOTES);
    expect((await getVersion(old, ada, 't', 1)).notes).toBe(SEED_NOTES);
  });
  it('a note a person wrote stays as it is', async () => {
    expect((await listVersions(deps('Initial version from the seed.', 'Ada Park'), ada, 't')).items[0]!.notes).toBe('Initial version from the seed.');
  });
});
