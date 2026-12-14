import { describe, expect, it } from 'vitest';
import { INNOVATION_DEFINITION } from '@intake/shared/definitions/seed/index';
import { makeAggregate, makeEvent } from '../../../../test/helpers/aggregates.ts';
import { brand, type IndexKey, type MappedItem } from './brand.ts';
import { BODY_COMPRESS_OVER, catalogFromItem, catalogItem, decodeBody, draftFromItem, draftItem, encodeBody } from './definitions.ts';
import { keys } from './keys.ts';
import { emailGuardItem, settingFromItem, settingItem, sponsorEventFromItem, sponsorEventItem, sponsorFromItem, sponsorItem } from './sponsors.ts';
import { domainReviewFromItem, domainReviewItem, eventFromItem, eventItem, referencePointerItem, rootFromItem, rootItem, summaryFromItem } from './submissions.ts';

const k: IndexKey = { pk: 'a', sk: 'b' };
const base = { pk: 'p', sk: 's' };

describe('item mapper: every index key is decided or it does not compile', () => {
  it('a missing GSI key is a compile error (checked by tsc in `npm run typecheck`)', () => {
    // @ts-expect-error GSI2 byStage is missing
    brand('submissionRoot', base, { gsi1: k, gsi5: null });
    // @ts-expect-error GSI1 byUser is missing
    brand('submissionRoot', base, { gsi2: k, gsi5: null });
    // @ts-expect-error the sparse attention index must be given as a key or as null, never left out
    brand('submissionRoot', base, { gsi1: k, gsi2: k });
    // @ts-expect-error GSI3 byDomain is missing
    brand('domainReview', base, { gsi5: null });
    // @ts-expect-error GSI4 activity is missing
    brand('historyEvent', base, {});
    // @ts-expect-error GSI5 must be decided for a draft
    brand('definitionDraft', base, {});
    expect(brand('catalog', base, {}).entity).toBe('catalog');
  });

  it('an item of one kind is not accepted where another is expected', () => {
    const root = rootItem(makeAggregate(), { kind: 'draft', owner: 'submitter' });
    // @ts-expect-error a submission root is not a catalog item
    const wrong: MappedItem<'catalog'> = root;
    expect(wrong).toBe(root);
  });

  it('a decided key is written to the item; a null sparse key leaves the attributes out', () => {
    const withKey = brand('definitionDraft', base, { gsi5: k });
    expect(withKey).toMatchObject({ gsi5pk: 'a', gsi5sk: 'b' });
    const without = brand('definitionDraft', base, { gsi5: null });
    expect('gsi5pk' in without).toBe(false);
  });
});

describe('submission root keys', () => {
  const agg = makeAggregate({ id: 'ID1', stage: 'triage', stageEnteredAt: '2026-01-06T09:00:00.000Z', updatedAt: '2026-01-06T09:30:00.000Z' });
  it('writes pk/sk and GSI1, GSI2 and GSI5 from domain fields', () => {
    const item = rootItem(agg, { kind: 'active', owner: 'ba' });
    expect(item).toMatchObject({
      pk: 'SUB#ID1',
      sk: 'AGG#META',
      gsi1pk: `USER#${agg.submitter.oid}`,
      gsi1sk: '2026-01-06T09:30:00.000Z#ID1',
      gsi2pk: 'STAGE#innovation#triage',
      gsi2sk: '2026-01-06T09:00:00.000Z#ID1',
      gsi5pk: 'ATTN#ROLE#ba',
      gsi5sk: '2026-01-06T09:00:00.000Z#ID1',
    });
  });
  it('attention follows the stage owner: submitter in draft, assignee when assigned, nobody while routed domains hold it', () => {
    expect(rootItem(agg, { kind: 'draft', owner: 'submitter' })['gsi5pk']).toBe(`ATTN#USER#${agg.submitter.oid}`);
    expect(rootItem({ ...agg, assignee: { oid: 'bea', name: 'Bea' } }, { kind: 'active', owner: 'ba' })['gsi5pk']).toBe('ATTN#USER#bea');
    expect('gsi5pk' in rootItem(agg, { kind: 'active', owner: 'routedDomains' })).toBe(false);
    expect(rootItem(agg, { kind: 'terminal', owner: 'ba' })['gsi5pk']).toBe(`ATTN#USER#${agg.submitter.oid}`);
    expect('gsi5pk' in rootItem({ ...agg, extra: { decisionSeenAt: '2026-01-07T00:00:00.000Z' } }, { kind: 'terminal', owner: 'ba' })).toBe(false);
  });
  it('round-trips through the item', () => {
    const full = makeAggregate({ reference: 'INN-2026-0001', previousStage: 'draft', assignee: { oid: 'o', name: 'N' }, extra: { a: 1 } });
    const item = rootItem(full, { kind: 'active', owner: 'ba' });
    expect(rootFromItem(JSON.parse(JSON.stringify(item)), [])).toEqual(full);
    expect(summaryFromItem(item)).toMatchObject({ id: full.id, reference: 'INN-2026-0001', assigneeName: 'N', finalDomains: [] });
  });
  it('derives finalDomains from the routing results', () => {
    const item = rootItem(makeAggregate({ extra: { routing: { results: [{ domain: 'security', final: true }, { domain: 'data', final: null }] } } }), { kind: 'active', owner: 'ba' });
    expect(item['finalDomains']).toEqual(['security']);
  });
});

describe('other items', () => {
  const agg = makeAggregate({ id: 'ID2', typeId: 'innovation', stage: 'domainReview' });
  it('domain review: GSI3 by status and GSI5 to the assignee or the domain role', () => {
    const open = domainReviewItem({ domain: 'security', status: 'awaiting', openedAt: '2026-01-06T10:00:00.000Z' }, agg);
    expect(open).toMatchObject({ pk: 'SUB#ID2', sk: 'AGG#DOMAIN#security', gsi3pk: 'DOMAIN#innovation#security#awaiting', gsi3sk: '2026-01-06T10:00:00.000Z#ID2', gsi5pk: 'ATTN#ROLE#domain:security', title: agg.title, stage: 'domainReview' });
    const assigned = domainReviewItem({ domain: 'security', status: 'needsReReview', openedAt: 'x', assignee: { oid: 'lena', name: 'L', at: 'y' } }, agg);
    expect(assigned['gsi5pk']).toBe('ATTN#USER#lena');
    const signed = domainReviewItem({ domain: 'security', status: 'signedOff', openedAt: 'x' }, agg);
    expect('gsi5pk' in signed).toBe(false);
    expect(domainReviewFromItem(open).domain).toBe('security');
  });
  it('history event: GSI4 by type and month; round-trips', () => {
    const e = makeEvent(agg, { at: '2026-03-04T05:06:07.000Z', id: 'EV1' });
    const item = eventItem(e);
    expect(item).toMatchObject({ pk: 'SUB#ID2', sk: 'EVT#2026-03-04T05:06:07.000Z#EV1', gsi4pk: 'ACT#innovation#2026-03', gsi4sk: '2026-03-04T05:06:07.000Z#EV1' });
    expect(eventFromItem(item)).toEqual(e);
  });
  it('reference pointer and counter keys', () => {
    expect(referencePointerItem('INN-2026-0001', 'ID2')).toMatchObject({ pk: 'REF#INN-2026-0001', sk: 'REF', submissionId: 'ID2' });
    expect(keys.referenceCounter('innovation', 2026)).toEqual({ pk: 'COUNTER', sk: 'REF#innovation#2026' });
  });
  it('catalog: none is stored as 0 and read back as null', () => {
    const entry = { id: 'legal', label: 'Legal', description: 'd', referencePrefix: 'LGL', order: 4, publishedVersion: null, version: 1 };
    const item = catalogItem(entry);
    expect(item).toMatchObject({ pk: 'CATALOG', sk: 'RTYPE#legal', publishedVersion: 0 });
    expect(catalogFromItem(item)).toEqual(entry);
  });
  it('definition draft: GSI5 for the admins only while dirty; versions sort as text', () => {
    const draft = { typeId: 'innovation', body: INNOVATION_DEFINITION, basedOnVersion: 1, revision: 2, dirty: true, updatedBy: 'ada', updatedAt: '2026-02-01T00:00:00.000Z' };
    const item = draftItem(draft, 'Innovation');
    expect(item).toMatchObject({ pk: 'DEF#innovation', sk: 'DRAFT', gsi5pk: 'ATTN#ROLE#admin', gsi5sk: '2026-02-01T00:00:00.000Z#innovation' });
    expect(draftFromItem(JSON.parse(JSON.stringify(item)))).toEqual(draft);
    expect('gsi5pk' in draftItem({ ...draft, dirty: false }, 'Innovation')).toBe(false);
    expect(keys.version('innovation', 12)).toEqual({ pk: 'DEF#innovation', sk: 'V#000012' });
    expect(keys.parseVersion('V#000012')).toBe(12);
  });
  it('a body over the limit is stored compressed and decodes to the same definition', () => {
    const big = { ...INNOVATION_DEFINITION, sections: [{ ...INNOVATION_DEFINITION.sections[0]!, intro: 'x'.repeat(BODY_COMPRESS_OVER + 10) }] };
    const stored = encodeBody(big);
    expect(stored.bodyEncoding).toBe('gzip+base64');
    expect(stored.body.length).toBeLessThan(BODY_COMPRESS_OVER);
    expect(decodeBody({ pk: 'a', sk: 'b', ...stored })).toEqual(big);
    expect(encodeBody(INNOVATION_DEFINITION).bodyEncoding).toBe('json');
  });
});

describe('sponsor items (ARCH-approved-sponsors 3.1)', () => {
  const actor = { oid: 'oid-ada', name: 'Ada Admin' };
  const record = {
    id: 'SP1', name: 'Sam Example', email: 'Sam.Example@Example.org', emailKey: 'sam.example@example.org', department: 'Dept', title: 'Chair',
    active: true, createdAt: '2026-01-01T00:00:00.000Z', createdBy: actor, updatedAt: '2026-01-01T00:00:00.000Z', updatedBy: actor, version: 1,
  };
  it('keys are exactly those of the data model and in no GSI', () => {
    expect(keys.sponsor('SP1')).toEqual({ pk: 'SPONSORS', sk: 'SPONSOR#SP1' });
    expect(keys.sponsorPrefix).toBe('SPONSOR#');
    expect(keys.sponsorEmail('a@example.org')).toEqual({ pk: 'SPONSORS', sk: 'EMAIL#a@example.org' });
    expect(keys.sponsorEvent('SP1', '2026-01-01T00:00:00.000Z', 'U1')).toEqual({ pk: 'SPONSORS', sk: 'EVT#SP1#2026-01-01T00:00:00.000Z#U1' });
    expect(keys.sponsorEventPrefix('SP1')).toBe('EVT#SP1#');
    expect(keys.intakeContactSetting).toEqual({ pk: 'SETTINGS', sk: 'INTAKE_CONTACT' });
    for (const item of [sponsorItem(record), emailGuardItem(record.emailKey, 'SP1'), sponsorEventItem({ sponsorId: 'SP1', kind: 'added', fields: [], actor, at: record.createdAt }, 'U1')]) {
      expect(Object.keys(item).filter((a) => a.startsWith('gsi'))).toEqual([]);
    }
  });
  it('a sponsor round-trips; sample is kept only when set', () => {
    expect(sponsorFromItem(JSON.parse(JSON.stringify(sponsorItem(record))))).toEqual(record);
    const sample = { ...record, sample: true as const };
    expect(sponsorFromItem(JSON.parse(JSON.stringify(sponsorItem(sample))))).toEqual(sample);
    expect('sample' in sponsorItem(record)).toBe(false);
  });
  it('the email guard names the sponsor; an event round-trips without values', () => {
    expect(emailGuardItem('a@example.org', 'SP1')).toMatchObject({ pk: 'SPONSORS', sk: 'EMAIL#a@example.org', sponsorId: 'SP1' });
    const e = { sponsorId: 'SP1', kind: 'changed' as const, fields: ['title'], actor, at: '2026-01-02T00:00:00.000Z' };
    expect(sponsorEventFromItem(JSON.parse(JSON.stringify(sponsorEventItem(e, 'U1'))))).toEqual(e);
  });
  it('the setting round-trips with a null contact and with a contact', () => {
    const none = { contact: null, version: 1, updatedAt: '2026-01-02T00:00:00.000Z', updatedBy: actor };
    expect(settingFromItem(JSON.parse(JSON.stringify(settingItem(none))))).toEqual(none);
    const some = { ...none, contact: { name: 'Intake team', email: 'intake@example.org', role: 'Help' }, sample: true as const, version: 2 };
    expect(settingFromItem(JSON.parse(JSON.stringify(settingItem(some))))).toEqual(some);
  });
});
