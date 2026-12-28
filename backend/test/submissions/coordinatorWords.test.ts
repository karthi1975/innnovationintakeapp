// On an IT request the person who handles it is the intake coordinator, never "business analyst" (also on records stored before), and staff
// read the day a request was SENT. Real routes over the in-memory table, the front-door seed and made-up data only.
import { beforeEach, describe, expect, it } from 'vitest';
import { runSeed } from '../../src/local/seed/index.ts';
import { PERSONAS } from '../../src/local/personas.ts';
import { frontDoorExample } from '../../src/local/seed/frontDoor/examples.ts';
import { SENT_AT_PAGE } from '../../src/usecases/submissions/response.ts';
import { apiFor } from '../helpers/api.ts';
import { buildTestDeps, type TestRuntime } from '../helpers/deps.ts';

const people = Object.fromEntries(PERSONAS.map((p) => [p.id, { ...p.auth, roles: [...p.auth.roles] }]));
let rt: TestRuntime;
let call: ReturnType<typeof apiFor>;
let id: string;
const files = async (who: string) => (await call('attachments.list', who, { params: { id } })).body;

beforeEach(async () => {
  rt = await buildTestDeps({ bootstrap: false, people });
  await runSeed(rt.deps, undefined, { profile: 'frontDoor' });
  call = apiFor(rt.deps);
  const all = (await rt.deps.submissionReader.listByUser(people['jamie-doe']!.oid, { limit: 100 })).items;
  id = all.find((i) => i.title === frontDoorExample('E3').title)!.id;
});

describe('an IT request names the intake coordinator', () => {
  it('on a file they added and removed', async () => {
    const started = await call('attachments.start', 'bea-lin', { params: { id }, body: { filename: 'plan.pdf', contentType: 'application/pdf', size: 10 } });
    expect(started.status).toBe(201);
    const aid = started.body.attachment.id as string;
    const rec = (await rt.deps.attachments.get(id, aid))!;
    expect(rec.uploadedByRole).toBe('Intake coordinator');
    await rt.blobs.writeObject(rec.blobKey, new Uint8Array(10), rec.contentType);
    expect((await call('attachments.complete', 'bea-lin', { params: { id, aid } })).status).toBe(200);
    expect((await call('attachments.remove', 'bea-lin', { params: { id, aid }, body: { reason: 'Wrong file.' } })).status).toBe(200);
    const list = await files('bea-lin');
    expect(list.items.find((f: { id: string }) => f.id === aid).removal.by).toBe('Intake coordinator');
    expect(list.intakeRole).toBe('Intake coordinator');
  });

  it('on a file stored with the old label', async () => {
    const base = { submissionId: id, contentType: 'application/pdf', size: 10, uploadedBy: 'oid-old', uploadedByName: 'Bea Lin', uploadedByRole: 'Business analyst', uploadedAt: '2026-01-05T09:30:00.000Z', version: 1 };
    await rt.deps.attachments.put({ ...base, id: 'OLD1', blobKey: 'k1', displayName: 'a.pdf', status: 'clean' });
    await rt.deps.attachments.put({ ...base, id: 'OLD2', blobKey: 'k2', displayName: 'b.pdf', status: 'removed', removal: { at: '2026-01-06T09:30:00.000Z', byRole: 'Business analyst' } });
    expect((await files('jamie-doe')).items.find((f: { id: string }) => f.id === 'OLD1').uploadedBy).toEqual({ name: 'Intake coordinator' });
    expect((await files('bea-lin')).items.find((f: { id: string }) => f.id === 'OLD2').removal.by).toBe('Intake coordinator');
  });

  it('when a reviewer has flagged the request already', async () => {
    const domain = 'architecture';
    expect((await call('review.flag', 'reviewer-architecture', { params: { id, domain }, body: { reason: 'Not ours.' } })).status).toBeLessThan(300);
    const again = await call('review.flag', 'reviewer-architecture', { params: { id, domain }, body: { reason: 'Not ours.' } });
    expect(again.body.error.message).toBe('You already flagged this request and the intake coordinator has not answered yet.');
    const detail = await call('review.get', 'reviewer-architecture', { params: { id, domain } });
    expect(JSON.stringify(detail.body.actions)).not.toMatch(/analyst/i);
  });
});

describe('the committee summary they edited', () => {
  it('says who edited it by the word of the request type', async () => {
    const agg = (await rt.deps.submissionReader.load(id))!;
    const committeeSummary = { text: 'Edited words.', confirmedBy: 'Bea Lin', confirmedAt: '2026-01-06T09:30:00.000Z', edited: true };
    await rt.deps.submissionWriter.commit({ ...agg, extra: { ...agg.extra, committeeSummary } }, agg.version, []);
    const r = await call('summary.get', 'bea-lin', { params: { id } });
    expect(r.body.confirmed).toMatchObject({ edited: true, editor: 'the intake coordinator' });
  });
});

describe('staff read the day a request was sent', () => {
  it('a sent time that cannot be read never fails the answer, also after a step was saved: it is left out and logged', async () => {
    const reader = rt.deps.submissionReader;
    const read = reader.history.bind(reader);
    reader.history = (hid, opts, page) => (page?.limit === SENT_AT_PAGE ? Promise.reject(new TypeError('SECRET words')) : read(hid, opts, page));
    const got = await call('submissions.get', 'bea-lin', { params: { id } });
    expect(got.status).toBe(200);
    expect(got.body).not.toHaveProperty('sentAt');
    const version = got.body.version as number;
    const step = await call('submissions.transition', 'bea-lin', { params: { id }, body: { transitionId: 'backToTriage', reason: 'Look again.', expectedVersion: version } });
    expect(step.status).toBe(200);
    const logged = rt.logger.events.filter((e) => e.event.kind === 'error');
    expect(logged[0]).toEqual({ level: 'warn', event: { kind: 'error', route: 'submissions.sentAt', code: 'INTERNAL', errName: 'TypeError' } });
    expect(JSON.stringify(rt.logger.events)).not.toContain('SECRET');
  });

  it('reads only a few pages for it', async () => {
    const reader = rt.deps.submissionReader;
    const read = reader.history.bind(reader);
    let pages = 0;
    reader.history = async (hid, opts, page) => {
      if (page?.limit !== SENT_AT_PAGE) return read(hid, opts, page);
      pages += 1;
      return { items: [], cursor: 'more' };
    };
    const got = await call('submissions.get', 'bea-lin', { params: { id } });
    expect(got.status).toBe(200);
    expect(got.body).not.toHaveProperty('sentAt');
    expect(pages).toBe(3);
  });

  it('the time of the send, not the time the draft was started; a requester is sent no such field', async () => {
    const agg = (await rt.deps.submissionReader.load(id))!;
    const events = (await rt.deps.submissionReader.history(id, { staff: true })).items;
    const sent = events.find((e) => e.action === 'submit')!;
    const staff = await call('submissions.get', 'bea-lin', { params: { id } });
    expect(staff.body.sentAt).toBe(sent.at);
    expect(staff.body.sentAt).not.toBe(agg.createdAt);
    expect((await call('submissions.get', 'jamie-doe', { params: { id } })).body).not.toHaveProperty('sentAt');
  });
});
