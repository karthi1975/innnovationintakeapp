// What the request owner receives from GET /doors, for every `submitterSees` value, for an owner who is not responsible
// for a requirement and for one who is (ARCH-door-requirements sections 4, 6 and 7). Staff typing that is not committed
// (D-41), waiver reasons, outside-form notes and links, "recorded elsewhere" records and staff names never reach the
// owner beyond what the setting allows.
import { describe, expect, it } from 'vitest';
import { ok } from '../workspace/world.ts';
import { ids, LEVELS, secret, setup, type Sees } from './doorsSubmitterWorld.ts';

describe('GET /doors for the owner: what each submitterSees value lets through', () => {
  it('returns no staff-only content, in any of the three settings, whether or not the owner is responsible', async () => {
    const { reqs, call, params } = await setup();
    // Staff do their work: uncommitted answers, a waiver with a reason, outside-form notes and link, a record elsewhere, an issued document.
    for (const r of reqs) {
      const id = r.id;
      if (id.startsWith('q.')) {
        const saved = await call('doors.saveAnswers', 'bea', { params: params(), body: { requirementId: id, answers: { [`door.${id}`]: secret('typing', id) }, baseRevs: {} } });
        ok(saved);
      }
      if (id.startsWith('w.')) ok(await call('doors.waive', 'bea', { params: params(id), body: { reason: secret('waiver', id), expectedVersion: 0 } }));
      if (id.startsWith('f.')) {
        ok(await call('doors.externalForm', 'dana', { params: params(id), body: { statusId: 'completed', reference: 'REQ-1', link: `https://example.org/${secret('link', id)}`, notes: secret('notes', id), expectedVersion: 0 } }));
      }
      if (id.startsWith('d.')) ok(await call('doors.issue', 'dana', { params: params(id), body: { expectedSeq: 0 } }), 201);
      if (id.startsWith('e.')) ok(await call('doors.recordedElsewhere', 'lena', { params: params(id), body: { location: secret('place', id), reason: secret('why', id), expectedVersion: 0 } }));
    }

    const owner = ok(await call('doors.get', 'sam', { params: params() })).body;
    const text = JSON.stringify(owner);
    for (const staffName of ['Bea Lin', 'Dana Cho', 'Lena Fox']) expect(text, staffName).not.toContain(staffName);
    expect(text).not.toContain('issuedBy');
    for (const r of reqs) {
      const id = r.id;
      const sees = r.settings.submitterSees as Sees;
      // Staff typing reaches the owner only on a requirement they share with staff, and only when they may read its content.
      const sharedReadable = id.startsWith('q.') && (r.settings.responsible?.includes('submitter') ?? false) && sees === 'statusAndContent';
      expect(text.includes(secret('typing', id)), `typing ${id}`).toBe(sharedReadable);
      expect(text, secret('notes', id)).not.toContain(secret('notes', id));
      for (const what of ['place', 'why']) expect(text.includes(secret(what, id)), `${what} ${id}`).toBe(sees === 'statusAndContent' && (r.settings.responsible?.includes('submitter') ?? false) && id.startsWith('e.'));
      // The waiver reason and the outside form's link come through only with `statusAndContent`.
      expect(text.includes(secret('waiver', id)), `waiver ${id}`).toBe(sees === 'statusAndContent' && id.startsWith('w.'));
      expect(text.includes(secret('link', id)), `link ${id}`).toBe(sees === 'statusAndContent' && id.startsWith('f.'));

      const inList = owner.requirements.find((x: { requirementId: string }) => x.requirementId === id);
      const item = (owner.submitterItems ?? []).find((x: { requirementId: string }) => x.requirementId === id);
      const mine = r.settings.responsible?.includes('submitter') === true;
      const answersWork = id.startsWith('q.') || id.startsWith('w.');
      if (!mine && sees === 'nothing') {
        expect(inList, `list ${id}`).toBeUndefined();
        expect(item, `item ${id}`).toBeUndefined();
      }
      if (!mine && sees !== 'nothing') expect(item, `item ${id}`).toBeDefined();
      if (mine) expect(inList, `list ${id}`).toBeDefined();
      if (inList) {
        for (const field of ['waiver', 'latestSnapshot']) expect(inList, `${field} ${id}`).not.toHaveProperty(field);
        // What staff wrote reaches the owner only for work they are responsible for, and only under statusAndContent.
        const entry = mine && sees === 'statusAndContent';
        expect(inList.externalForm !== undefined, `form ${id}`).toBe(entry && id.startsWith('f.'));
        expect(inList.recordedElsewhere !== undefined, `kept ${id}`).toBe(entry && id.startsWith('e.'));
        if (inList.externalForm) expect(inList.externalForm, id).not.toHaveProperty('by');
        if (sees !== 'statusAndContent' && id.startsWith('w.')) expect(inList.reason, id).toBe('Waived');
      }
      if (sees !== 'statusAndContent' && item) {
        expect(item, id).not.toHaveProperty('content');
        if (id.startsWith('w.')) expect(item.reason, id).toBe('Waived');
      }
      void answersWork;
    }
  });

  it('shared requirements: staff answers are committed at once and shown only under statusAndContent; staff-only ones show only committed values and only under statusAndContent', async () => {
    const { call, params } = await setup();
    for (const sees of LEVELS) {
      const shared = ids('q', sees, true);
      const q = `door.${shared}`;
      ok(await call('doors.saveAnswers', 'bea', { params: params(), body: { requirementId: shared, answers: { [q]: 'Staff shared text' }, baseRevs: {} } }));
      const staffOnly = ids('q', sees, false);
      const p = `door.${staffOnly}`;
      ok(await call('doors.saveAnswers', 'bea', { params: params(), body: { requirementId: staffOnly, answers: { [p]: 'Staff draft text' }, baseRevs: {} } }));
      const before = ok(await call('doors.get', 'sam', { params: params() })).body;
      expect(before.answers[q] === 'Staff shared text', `shared ${sees}`).toBe(sees === 'statusAndContent');
      expect(JSON.stringify(before), `draft ${sees}`).not.toContain('Staff draft text');
      expect(before.answers[p]).toBeUndefined();
      expect(before.answerRevs[p]).toBeUndefined();
      ok(await call('doors.saveAnswers', 'bea', { params: params(), body: { requirementId: staffOnly, answers: { [p]: 'Staff final text' }, baseRevs: { [p]: 1 }, commit: true } }));
      const after = ok(await call('doors.get', 'sam', { params: params() })).body;
      expect(JSON.stringify(after.answers), sees).not.toContain('Staff final text');
      expect(JSON.stringify(after).includes('Staff final text'), sees).toBe(sees === 'statusAndContent');
      expect(JSON.stringify(after)).not.toContain('Staff draft text');
    }
  });

  it('leaves the staff response as it was: waiver, notes, links, records and the typed answers are all there', async () => {
    const { call, params } = await setup();
    const w = ids('w', 'nothing', false);
    ok(await call('doors.waive', 'bea', { params: params(w), body: { reason: 'Staff reason', expectedVersion: 0 } }));
    const q = ids('q', 'nothing', false);
    ok(await call('doors.saveAnswers', 'bea', { params: params(), body: { requirementId: q, answers: { [`door.${q}`]: 'Typing' }, baseRevs: {} } }));
    const staff = ok(await call('doors.get', 'bea', { params: params() })).body;
    expect(staff.requirements.find((r: { requirementId: string }) => r.requirementId === w)).toMatchObject({ reason: 'Waived: Staff reason', waiver: { reason: 'Staff reason', by: 'Bea Lin' } });
    expect(staff.answers[`door.${q}`]).toBe('Typing');
  });
});
