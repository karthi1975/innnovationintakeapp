// A reviewer acts on a request's door requirements only once that domain's review has opened (ARCH-door-requirements
// section 7). Before that the reviewer of the right IT domain is refused on every door route, read or write, even though
// the requirement names the reviewer as responsible.
import { describe, expect, it } from 'vitest';
import { apiFor } from '../helpers/api.ts';
import { buildTestDeps } from '../helpers/deps.ts';
import { ok } from '../workspace/world.ts';
import { makeDoorRequest, PEOPLE_DOORS, publishDoorType } from './doors.world.ts';

type Reviews = { domain: string; status: 'awaiting'; openedAt: string }[];
const open = (domain: string): Reviews[number] => ({ domain, status: 'awaiting', openedAt: '2026-01-05T09:00:00.000Z' });

async function world(domainReviews: Reviews) {
  const rt = await buildTestDeps({ people: PEOPLE_DOORS });
  await publishDoorType(rt);
  const agg = await makeDoorRequest(rt, PEOPLE_DOORS['sam']!.oid, { domainReviews });
  const call = apiFor(rt.deps);
  const id = agg.id;
  const p = (rid?: string) => ({ id, ...(rid ? { rid } : {}) });
  // Every door route a reviewer could be responsible for, as the reviewer of the named domain would call it.
  const writes = (who: string, domain: 'security' | 'legal') =>
    domain === 'security'
      ? [
          ['saveAnswers', () => call('doors.saveAnswers', who, { params: p(), body: { requirementId: 'security.q', answers: { 'door.sec': 'x' }, baseRevs: {} } })],
          ['externalForm', () => call('doors.externalForm', who, { params: p('security.irq'), body: { statusId: 'completed', expectedVersion: 0 } })],
          ['issue', () => call('doors.issue', who, { params: p('security.doc'), body: { expectedSeq: 0 } })],
          ['aiDraft', () => call('doors.aiDraft', who, { params: p('security.q') })],
          ['aiDecide', () => call('doors.aiDecide', who, { params: { ...p('security.q'), sid: 'nope' }, body: { decision: 'reject' } })],
          ['waive', () => call('doors.waive', who, { params: p('security.q'), body: { reason: 'Not needed.', expectedVersion: 0 } })],
          ['unwaive', () => call('doors.unwaive', who, { params: p('security.q'), body: { reason: 'Back.', expectedVersion: 0 } })],
        ]
      : [
          ['recordedElsewhere', () => call('doors.recordedElsewhere', who, { params: p('legal.doc'), body: { location: 'A made-up shelf', reason: 'No uploads.', expectedVersion: 0 } })],
          ['saveAnswers', () => call('doors.saveAnswers', who, { params: p(), body: { requirementId: 'legal.q', answers: { 'door.legal': 'x' }, baseRevs: {} } })],
        ];
  return { rt, call, id, p, writes: writes as (w: string, d: 'security' | 'legal') => [string, () => Promise<{ status: number }>][] };
}

describe('a reviewer is refused on every door route before that domain review has opened', () => {
  it('no review is open yet: the Security reviewer gets 403 on every door write and on the reads', async () => {
    const w = await world([]);
    for (const [name, run] of w.writes('dana', 'security')) expect((await run()).status, name).toBe(403);
    for (const [name, run] of w.writes('lena', 'legal')) expect((await run()).status, `legal ${name}`).toBe(403);
    expect((await w.call('doors.get', 'dana', { params: w.p() })).status).toBe(403);
    expect((await w.call('doors.snapshots', 'dana', { params: w.p('security.doc') })).status).toBe(403);
    // Nothing was written.
    expect((await w.rt.deps.doors.load(w.id)).answers.version).toBe(0);
    expect(ok(await w.call('doors.get', 'bea', { params: w.p() })).body.requirements.length).toBeGreaterThan(0);
  });

  it('only Security has opened: the Legal reviewer is refused, the Security reviewer is not, and Legal works once its review opens', async () => {
    const w = await world([open('security')]);
    for (const [name, run] of w.writes('lena', 'legal')) expect((await run()).status, `legal ${name}`).toBe(403);
    expect((await w.call('doors.get', 'lena', { params: w.p() })).status).toBe(403);
    expect((await w.call('doors.saveAnswers', 'dana', { params: w.p(), body: { requirementId: 'security.q', answers: { 'door.sec': 'x' }, baseRevs: {} } })).status).toBe(200);

    const later = await world([open('security'), open('legal')]);
    expect((await later.call('doors.saveAnswers', 'lena', { params: later.p(), body: { requirementId: 'legal.q', answers: { 'door.legal': 'x' }, baseRevs: {} } })).status).toBe(200);
  });
});
