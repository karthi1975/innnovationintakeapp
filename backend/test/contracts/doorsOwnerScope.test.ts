// The owner's own work against what the `submitterSees` setting lets them read of others' work (R1 to R4 of the QA re-run).
// An owner who is responsible for a requirement always sees their OWN entries for it, never staff identities, waiver
// reasons or staff typing that is not committed beyond what the setting allows.
import { describe, expect, it } from 'vitest';
import { ok } from '../workspace/world.ts';
import { ids, LEVELS, secret, setup } from './doorsSubmitterWorld.ts';

describe('R1: an issued document is read by the owner only under statusAndContent', () => {
  it('the issue response carries the content only then; otherwise the version number and the time', async () => {
    const { call, params } = await setup();
    for (const sees of LEVELS) {
      const d = ids('d', sees, true);
      const r = ok(await call('doors.issue', 'sam', { params: params(d), body: { expectedSeq: 0 } }), 201);
      expect(r.body.snapshot.seq, sees).toBe(1);
      expect(typeof r.body.snapshot.issuedAt, sees).toBe('string');
      if (sees === 'statusAndContent') expect(r.body.snapshot.model, sees).toBeDefined();
      else {
        expect(Object.keys(r.body.snapshot).sort(), sees).toEqual(['issuedAt', 'seq']);
        expect(JSON.stringify(r.body), sees).not.toContain('Review of');
      }
    }
  });

  it('staff get the whole snapshot from their own issue, as before', async () => {
    const { call, params } = await setup();
    const r = ok(await call('doors.issue', 'dana', { params: params(ids('d', 'nothing', true)), body: { expectedSeq: 0 } }), 201);
    expect(r.body.snapshot).toMatchObject({ seq: 1, issuedBy: 'Dana Cho', model: { title: 'Review of A door request' } });
  });

  it('the snapshot list and read routes are refused to the owner below statusAndContent', async () => {
    const { call, params } = await setup();
    for (const sees of ['nothing', 'status'] as const) {
      const d = ids('d', sees, true);
      ok(await call('doors.issue', 'dana', { params: params(d), body: { expectedSeq: 0 } }), 201);
      expect((await call('doors.snapshots', 'sam', { params: params(d) })).status, sees).toBe(403);
      expect((await call('doors.snapshot', 'sam', { params: { ...params(d), n: '1' } })).status, sees).toBe(403);
    }
  });
});

describe('R3: a staff name goes with an act the owner is allowed to read', () => {
  it('who issued a version is shown to the owner under statusAndContent only (the route is closed below it)', async () => {
    const { call, params } = await setup();
    const d = ids('d', 'statusAndContent', false);
    ok(await call('doors.issue', 'dana', { params: params(d), body: { expectedSeq: 0 } }), 201);
    const list = ok(await call('doors.snapshots', 'sam', { params: params(d) }));
    expect(list.body.items[0]).toMatchObject({ seq: 1, issuedBy: 'Dana Cho' });
    expect(JSON.stringify(ok(await call('doors.get', 'sam', { params: params() })).body)).not.toContain('Dana Cho');
  });
});

describe('R2: the owner sees their own outside-form and kept-elsewhere entries for work they are responsible for', () => {
  it('under every setting, what the owner typed comes back to them, with their own name', async () => {
    for (const sees of LEVELS) {
      const { call, params } = await setup();
      const f = ids('f', sees, true);
      const e = ids('e', sees, true);
      ok(await call('doors.externalForm', 'sam', { params: params(f), body: { statusId: 'completed', reference: 'REQ-9', link: `https://example.org/${secret('link', f)}`, notes: secret('notes', f), expectedVersion: 0 } }));
      ok(await call('doors.recordedElsewhere', 'sam', { params: params(e), body: { location: secret('place', e), reason: secret('why', e), expectedVersion: 0 } }));
      const owner = ok(await call('doors.get', 'sam', { params: params() })).body;
      const form = owner.requirements.find((x: { requirementId: string }) => x.requirementId === f);
      const kept = owner.requirements.find((x: { requirementId: string }) => x.requirementId === e);
      expect(form.externalForm, sees).toMatchObject({ statusId: 'completed', reference: 'REQ-9', link: `https://example.org/${secret('link', f)}`, notes: secret('notes', f), by: 'Sam Ortiz' });
      expect(kept.recordedElsewhere, sees).toMatchObject({ location: secret('place', e), reason: secret('why', e), by: 'Sam Ortiz' });
    }
  });

  it('what staff wrote reaches a responsible owner only under statusAndContent, with no name and no notes; a non-responsible owner gets none', async () => {
    for (const sees of LEVELS) {
      const { call, params } = await setup();
      const f = ids('f', sees, true);
      const e = ids('e', sees, true);
      const fs = ids('f', sees, false);
      ok(await call('doors.externalForm', 'dana', { params: params(f), body: { statusId: 'completed', reference: 'REQ-1', link: `https://example.org/${secret('link', f)}`, notes: secret('notes', f), expectedVersion: 0 } }));
      ok(await call('doors.recordedElsewhere', 'lena', { params: params(e), body: { location: secret('place', e), reason: secret('why', e), expectedVersion: 0 } }));
      ok(await call('doors.externalForm', 'dana', { params: params(fs), body: { statusId: 'completed', notes: secret('notes', fs), expectedVersion: 0 } }));
      const owner = ok(await call('doors.get', 'sam', { params: params() })).body;
      const text = JSON.stringify(owner);
      for (const n of ['Dana Cho', 'Lena Fox', secret('notes', f), secret('notes', fs)]) expect(text, `${sees} ${n}`).not.toContain(n);
      const form = owner.requirements.find((x: { requirementId: string }) => x.requirementId === f);
      const kept = owner.requirements.find((x: { requirementId: string }) => x.requirementId === e);
      if (sees === 'statusAndContent') {
        expect(form.externalForm).toMatchObject({ statusId: 'completed', reference: 'REQ-1' });
        expect(form.externalForm).not.toHaveProperty('by');
        expect(kept.recordedElsewhere).toMatchObject({ location: secret('place', e), reason: secret('why', e) });
        expect(kept.recordedElsewhere).not.toHaveProperty('by');
      } else {
        expect(form, sees).not.toHaveProperty('externalForm');
        expect(kept, sees).not.toHaveProperty('recordedElsewhere');
      }
      expect(owner.requirements.find((x: { requirementId: string }) => x.requirementId === fs)).toBeUndefined();
    }
  });
});

describe('R4: the revisions the owner receives move only with answers the owner works on and may read', () => {
  const staffOnly = ids('q', 'statusAndContent', false);
  const shared = ids('q', 'statusAndContent', true);
  const field = `door.${shared}`;
  const saveAs = (w: Awaited<ReturnType<typeof setup>>, who: string, rid: string, f: string, value: string, base: number, commit?: boolean) =>
    w.call('doors.saveAnswers', who, { params: w.params(), body: { requirementId: rid, answers: { [f]: value }, baseRevs: { [f]: base }, ...(commit ? { commit } : {}) } });

  it('staff typing on a staff-only requirement does not change what GET /doors tells the owner', async () => {
    const w = await setup();
    ok(await saveAs(w, 'sam', shared, field, 'Mine', 0));
    const before = ok(await w.call('doors.get', 'sam', { params: w.params() })).body;
    ok(await saveAs(w, 'bea', staffOnly, `door.${staffOnly}`, 'Staff draft one', 0));
    ok(await saveAs(w, 'bea', staffOnly, `door.${staffOnly}`, 'Staff draft two', 1, true));
    const after = ok(await w.call('doors.get', 'sam', { params: w.params() })).body;
    expect({ revs: after.answerRevs, version: after.answersVersion, answers: after.answers }).toEqual({ revs: before.answerRevs, version: before.answersVersion, answers: before.answers });
    expect(JSON.stringify(after.answers)).not.toContain('Staff draft');
  });

  it('on a shared requirement the owner gets conflict detection for their own saves and for staff saves, which are committed at once', async () => {
    const w = await setup();
    const first = ok(await saveAs(w, 'sam', shared, field, 'One', 0));
    const stale = await saveAs(w, 'sam', shared, field, 'Two', 0);
    expect(stale.status).toBe(409);
    expect(stale.body.error.currentAnswers[field]).toBe('One');
    const second = ok(await saveAs(w, 'sam', shared, field, 'Two', first.body.answerRevs[field]));
    ok(await saveAs(w, 'bea', shared, field, 'Staff value', second.body.answerRevs[field]));
    const late = await saveAs(w, 'sam', shared, field, 'Four', second.body.answerRevs[field]);
    expect(late.status).toBe(409);
    expect(late.body.error.currentAnswers[field]).toBe('Staff value');
    expect(late.body.error.currentVersion).toBe(ok(await w.call('doors.get', 'sam', { params: w.params() })).body.answersVersion);
  });
});
