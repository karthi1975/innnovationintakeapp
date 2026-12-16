import { describe, expect, it } from 'vitest';
import type { DocumentChunkEntry, RequestIndexEntry } from '@intake/shared/ports/retrieval';
import { keys } from './keys.ts';
import { decodeVector, encodeVector, entryFromItem, entryItem, metaFromItem, metaItem } from './retrieval.ts';

export const sampleRequest = (id: string, over: Partial<RequestIndexEntry> = {}): RequestIndexEntry => ({
  id,
  reference: `ITR-2026-${id}`,
  terms: { alpha: 3, beta: 1 },
  length: 42,
  fieldsHash: 'a'.repeat(64),
  access: { domains: ['security', 'data'] },
  stage: 'triage',
  submittedAt: '2026-03-01T09:00:00.000Z',
  submissionVersion: 2,
  indexedAt: '2026-03-01T09:00:05.000Z',
  ...over,
});

describe('retrieval keys', () => {
  it('builds the corpus partition keys', () => {
    expect(keys.simIndexMeta('REQ#itRequest')).toEqual({ pk: 'SIMIDX#REQ#itRequest', sk: 'META' });
    expect(keys.simIndexEntry('REQ#itRequest', 'S1')).toEqual({ pk: 'SIMIDX#REQ#itRequest', sk: 'ENTRY#S1' });
    expect(keys.simIndexPk('DOC#c1')).toBe('SIMIDX#DOC#c1');
    expect(keys.simIndexEntryPrefix).toBe('ENTRY#');
  });

  it('collides with no existing partition or sort prefix', () => {
    const pks = [
      'CATALOG', keys.definitionPk('t'), keys.submissionPk('x'), keys.referencePointer('R').pk, keys.referenceCounter('t', 2026).pk,
      keys.sponsorsPk, keys.intakeContactSetting.pk, keys.byUser('o', 'u', 'i').pk, keys.byStagePk('t', 'triage'),
      keys.byDomainPk('t', 'security', 'awaiting'), keys.activity('t', '2026-01-01T00:00:00Z', 'i').pk, keys.attentionPk('x'),
    ];
    for (const pk of pks) {
      expect(pk.startsWith(keys.simIndexPrefix)).toBe(false);
      expect(keys.simIndexPk('REQ#t').startsWith(pk.split('#')[0] + '#')).toBe(pk.split('#')[0] === 'SIMIDX');
    }
    const pk = keys.simIndexPk('REQ#t');
    expect(pks).not.toContain(pk);
  });

  it('keeps existing keys unchanged', () => {
    expect(keys.root('S1')).toEqual({ pk: 'SUB#S1', sk: 'AGG#META' });
    expect(keys.sponsor('SP1')).toEqual({ pk: 'SPONSORS', sk: 'SPONSOR#SP1' });
    expect(keys.catalog('t')).toEqual({ pk: 'CATALOG', sk: 'RTYPE#t' });
  });
});

describe('retrieval mappers', () => {
  it('round-trips a request entry without a vector', () => {
    const e = sampleRequest('S1');
    const back = entryFromItem(entryItem('REQ#t', e));
    expect(back).toEqual(e);
    expect('vector' in back).toBe(false);
  });

  it('round-trips a float32 vector bit-exact, including special values', () => {
    const v = new Float32Array([0, -0, 1.5, -3.25e-30, 3.4e38, NaN, Infinity, -Infinity, 1e-45]);
    const out = decodeVector(encodeVector(v));
    expect(Array.from(new Uint32Array(out.buffer))).toEqual(Array.from(new Uint32Array(v.buffer)));
    const sub = new Float32Array(new ArrayBuffer(24), 8, 4).fill(0.1);
    expect(Array.from(decodeVector(encodeVector(sub)))).toEqual(Array.from(sub));
  });

  it('round-trips an entry with vector fields', () => {
    const e = sampleRequest('S2', { vector: new Float32Array([0.1, 0.2]), vectorModel: 'text-embedding-3-small', vectorDims: 2, vectorHash: 'b'.repeat(64) });
    const back = entryFromItem(entryItem('REQ#t', e)) as RequestIndexEntry;
    expect(back).toEqual(e);
    expect(back.vector).toBeInstanceOf(Float32Array);
  });

  it('stores only terms, numbers, hashes, ids, domains and timestamps for a request entry', () => {
    const smuggled = { ...sampleRequest('S3'), text: 'we need a new patient portal', title: 'Secret title', answers: { a: 'x' } } as unknown as RequestIndexEntry;
    const item = entryItem('REQ#t', smuggled);
    expect(Object.keys(item).sort()).toEqual(
      ['access', 'entity', 'fieldsHash', 'id', 'indexedAt', 'length', 'pk', 'reference', 'sk', 'stage', 'submissionVersion', 'submittedAt', 'terms'].sort(),
    );
    expect(JSON.stringify(item)).not.toMatch(/portal|Secret|answers/);
  });

  it('keeps chunk text only on document entries', () => {
    const d: DocumentChunkEntry = { id: 'D1#001', terms: { x: 1 }, length: 1, fieldsHash: 'c', indexedAt: '2026-01-01T00:00:00.000Z', text: 'Published policy', docId: 'D1', version: 1, heading: 'H', effectiveDate: '2026-01-01' };
    const item = entryItem('DOC#c', d);
    expect(item['text']).toBe('Published policy');
    expect(entryFromItem(item)).toEqual(d);
  });

  it('round-trips META', () => {
    const m = { count: 3, version: 9, model: 'text-embedding-3-small' };
    expect(metaFromItem(metaItem('REQ#t', m))).toEqual(m);
  });
});
