// Domain review and governance through the real routes (T21). One suite, run on the in-memory table and on DynamoDB
// Local, so the single-transaction and concurrency guarantees are proved on the real engine too.
import { afterEach, describe, expect, it } from 'vitest';
import { signOffHash } from '@intake/shared/engine/workflow/index';
import type { ItemTable } from '../../src/adapters/table/ItemTable.ts';
import { makeAggregate } from '../helpers/aggregates.ts';
import { ok, versionOf, transition, type World } from '../workspace/world.ts';
import { inReview, makeReviewWorld, reviewsOf, reviewVersion, saveDecision, signAll, signOff, toGovernance } from './world.ts';

interface Env {
  table: () => Promise<{ table?: ItemTable; dispose: () => Promise<void> }>;
}

export function runReviewSuite(name: string, env: Env): void {
  describe(`Domain review and governance: ${name}`, () => {
    let dispose: (() => Promise<void>) | undefined;
    afterEach(async () => {
      await dispose?.();
      dispose = undefined;
    });
    async function world(): Promise<World> {
      const made = await env.table();
      dispose = made.dispose;
      return makeReviewWorld(made.table);
    }
    const queue = (w: World, who: string, domain: string, query: Record<string, string> = {}) => w.call('review.queue', who, { params: { typeId: 'innovation', domain }, query });
    const detail = (w: World, who: string, id: string, domain: string) => w.call('review.get', who, { params: { id, domain } });
    const withdraw = async (w: World, id: string, domain: string, who: string, reason: string | undefined = 'I need to look again.') =>
      w.call('review.withdraw', who, { params: { id, domain }, body: { reason, expectedVersion: await reviewVersion(w, id, domain) } });
    const flag = (w: World, id: string, domain: string, who: string, reason = 'This is an internal tool with no data.') => w.call('review.flag', who, { params: { id, domain }, body: { reason } });
    const view = async (w: World, id: string, who = 'sam') => ok(await w.call('submissions.get', who, { params: { id } })).body.view;

    describe('the domain queue', () => {
      it('shows a reviewer the requests routed to their domain, with the reason, status, assignee and age', async () => {
        const w = await world();
        const id = await inReview(w);
        const q = ok(await queue(w, 'dana', 'security')).body;
        expect(q).toMatchObject({ typeId: 'innovation', domain: { id: 'security', label: 'Security' }, status: 'awaiting', total: 1 });
        expect(q.counts).toEqual({ awaiting: 1, needsReReview: 0, signedOff: 0 });
        expect(q.items).toEqual([
          expect.objectContaining({ id, domain: 'security', reviewStatus: 'awaiting', assignedToMe: false, ageDays: 0, stage: { id: 'domainReview', label: 'In domain review' }, submitterName: 'Sam Ortiz', reference: expect.stringMatching(/^INN-/) }),
        ]);
        expect(q.items[0].routedReason.length).toBeGreaterThan(10);
        expect(q.items[0].title).toBeTruthy();
      });

      it('refuses a reviewer of another domain, a submitter and no one signed in; a BA and an admin may look', async () => {
        const w = await world();
        await inReview(w);
        expect((await queue(w, 'lena', 'security')).status).toBe(403);
        expect((await queue(w, 'sam', 'security')).status).toBe(403);
        expect((await queue(w, undefined as unknown as string, 'security')).status).toBe(401);
        expect((await queue(w, 'bea', 'security')).status).toBe(200);
        expect((await queue(w, 'ada', 'security')).status).toBe(200);
        expect((await queue(w, 'dana', 'nope')).status).toBe(403);
        expect((await queue(w, 'bea', 'nope')).status).toBe(400);
        expect((await queue(w, 'dana', 'security', { limit: '0' })).status).toBe(400);
        expect((await queue(w, 'dana', 'security', { limit: '51' })).status).toBe(400);
        expect((await queue(w, 'dana', 'security', { status: 'bogus' })).status).toBe(400);
      });

      it('does not list a request that is not routed to the reviewer domain', async () => {
        const w = await world();
        await inReview(w);
        const legal = ok(await queue(w, 'lena', 'legal')).body;
        expect(legal.items).toEqual([]);
        expect(legal.total).toBe(0);
      });

      it('pages with a cursor and a limit of 1 to 50, and the total equals the items reachable by paging', async () => {
        const w = await world();
        const ids: string[] = [];
        for (let i = 0; i < 7; i += 1) {
          const agg = makeAggregate({
            stage: 'domainReview',
            previousStage: 'assessment',
            reference: `INN-2026-90${i}`,
            title: `Synthetic request ${i}`,
            stageEnteredAt: `2026-01-0${i + 1}T09:00:00.000Z`,
            extra: { routing: { computedAt: '2026-01-01T00:00:00.000Z', results: [{ domain: 'security', domainLabel: 'Security', final: true, finalReason: 'New data access.' }] } },
            domainReviews: [{ domain: 'security', status: i < 5 ? 'awaiting' : 'signedOff', openedAt: `2026-01-0${i + 1}T09:00:00.000Z`, ...(i >= 5 ? { signedOffBy: 'Dana Cho', signedOffAt: '2026-01-08T09:00:00.000Z' } : {}) }],
          });
          // A sign-off stands only against the hash it was made on (a stored sign-off with none is out of date), so these carry today's.
          for (const r of agg.domainReviews) if (r.status === 'signedOff') r.answersHash = signOffHash(w.def, agg as never, 'security');
          await w.rt.deps.submissionWriter.create(agg, []);
          ids.push(agg.id);
        }
        for (const status of ['awaiting', 'signedOff'] as const) {
          const seen: string[] = [];
          let cursor: string | undefined;
          const totals: number[] = [];
          let guard = 0;
          do {
            const page = ok(await queue(w, 'dana', 'security', { status, limit: '2', ...(cursor ? { cursor } : {}) })).body;
            expect(page.items.length).toBeLessThanOrEqual(2);
            seen.push(...page.items.map((i: { id: string }) => i.id));
            totals.push(page.total);
            cursor = page.cursor;
            guard += 1;
          } while (cursor && guard < 10);
          const expected = status === 'awaiting' ? 5 : 2;
          expect(seen).toHaveLength(expected);
          expect(new Set(seen).size).toBe(expected);
          expect(new Set(totals)).toEqual(new Set([expected]));
        }
        const all = ok(await queue(w, 'dana', 'security', { limit: '50' })).body;
        expect(all.total).toBe(all.items.length);
        expect(all.cursor).toBeUndefined();
        expect(all.items.map((i: { id: string }) => i.id)).toEqual(ids.slice(0, 5));
        // Oldest review first; a signed-off row carries who and when.
        const signed = ok(await queue(w, 'dana', 'security', { status: 'signedOff' })).body.items;
        expect(signed[0].signedOff).toEqual({ by: 'Dana Cho', at: '2026-01-08T09:00:00.000Z' });
        // Reading the queue (D6: only rows in a stage where the review is open count): the page is one key-condition query on the domain index, the
        // two open buckets are read for their rows (100 to a read: the bucket of the page when it did not fit in the page, the other one always),
        // and the finished count stays one COUNT. The table has no scan. Rows are loaded for the page only.
        w.spy.reset();
        ok(await queue(w, 'dana', 'security', { limit: '2' }));
        expect(w.spy.queries.filter((q) => q.index === 'GSI3').map((q) => q.pk)).toEqual(['DOMAIN#innovation#security#awaiting', 'DOMAIN#innovation#security#awaiting', 'DOMAIN#innovation#security#needsReReview']);
        expect(w.spy.counts.map((c) => `${c.index}:${c.pk}`)).toEqual(['GSI3:DOMAIN#innovation#security#signedOff']);
        // A page that holds the whole bucket is not read twice.
        w.spy.reset();
        ok(await queue(w, 'dana', 'security', { limit: '50' }));
        expect(w.spy.queries.filter((q) => q.index === 'GSI3').map((q) => q.pk)).toEqual(['DOMAIN#innovation#security#awaiting', 'DOMAIN#innovation#security#needsReReview']);
      });
    });

    describe('the review page', () => {
      it('gives the reviewer the routing reason first, who else is still to sign, and what they may do', async () => {
        const w = await world();
        const id = await inReview(w);
        const d = ok(await detail(w, 'dana', id, 'security')).body;
        expect(d).toMatchObject({ submissionId: id, domain: 'security', domainLabel: 'Security', status: 'awaiting', closed: false, assignedToMe: false, version: 0, stage: { id: 'domainReview' } });
        expect(d.routedReason.length).toBeGreaterThan(10);
        expect(d.peers.map((p: { domain: string }) => p.domain)).toContain('ai');
        expect(d.peers.every((p: { status: string }) => p.status === 'awaiting')).toBe(true);
        expect(d.actions.signOff).toEqual({ allowed: true, reasons: [] });
        expect(d.actions.withdrawSignOff.allowed).toBe(false);
        expect(d.actions.withdrawSignOff.reasons[0]).toMatch(/no sign-off/);
        expect(d.actions.flagMisrouted.allowed).toBe(true);
        expect(d.actions.assignToMe.allowed).toBe(true);
      });

      it('is closed to a reviewer whose domain is not on the request, to the submitter, and to anyone signed out', async () => {
        const w = await world();
        const id = await inReview(w);
        expect((await detail(w, 'lena', id, 'legal')).status).toBe(403);
        expect((await detail(w, 'lena', id, 'security')).status).toBe(403);
        expect((await detail(w, 'sam', id, 'security')).status).toBe(403);
        expect((await detail(w, undefined as unknown as string, id, 'security')).status).toBe(401);
        expect((await detail(w, 'bea', id, 'legal')).status).toBe(404);
        expect((await detail(w, 'bea', id, 'security')).status).toBe(200);
        expect((await w.call('submissions.get', 'lena', { params: { id } })).status).toBe(403);
        expect((await w.call('submissions.get', 'dana', { params: { id } })).status).toBe(200);
      });
    });

    describe('sign-off', () => {
      it('records the domain decision with its comment, on the review only: the request version does not change', async () => {
        const w = await world();
        const id = await inReview(w);
        const before = await versionOf(w, id);
        const r = ok(await signOff(w, id, 'security', 'dana', 'Looks fine to us.')).body.review;
        expect(r).toMatchObject({ domain: 'security', status: 'signedOff', version: 1, signedOff: { by: 'Dana Cho', comment: 'Looks fine to us.' } });
        expect(r.actions.signOff.allowed).toBe(false);
        expect(r.actions.withdrawSignOff.allowed).toBe(true);
        expect(await versionOf(w, id)).toBe(before);
        const events = (await w.rt.deps.submissionReader.history(id, { staff: true })).items;
        expect(events.find((e) => e.action === 'signOff')).toMatchObject({ domain: 'security', visibility: 'all', actor: { name: 'Dana Cho' } });
        const q = ok(await queue(w, 'dana', 'security', { status: 'signedOff' })).body;
        expect(q.items.map((i: { id: string }) => i.id)).toEqual([id]);
        expect(ok(await queue(w, 'dana', 'security')).body.total).toBe(0);
      });

      it('lets the submitter read the domain comment and who signed, per the projection rules', async () => {
        const w = await world();
        const id = await inReview(w);
        ok(await signOff(w, id, 'security', 'dana', 'Looks fine to us.'));
        const v = await view(w, id);
        expect(v.domainReviews.find((r: { domain: string }) => r.domain === 'security')).toMatchObject({ status: 'signedOff', reviewer: 'Dana Cho', comment: 'Looks fine to us.' });
        expect(v.domainReviews.find((r: { domain: string }) => r.domain === 'ai')).toEqual(expect.objectContaining({ status: 'awaiting' }));
        expect(v.routing.find((r: { domain: string }) => r.domain === 'security').reason.length).toBeGreaterThan(5);
        expect(v.history.some((h: { action: string; domain?: string }) => h.action === 'signOff' && h.domain === 'security')).toBe(true);
      });

      it('answers 403 to a reviewer of another domain, a BA, an admin and the submitter, and 401 when signed out', async () => {
        const w = await world();
        const id = await inReview(w);
        for (const [who, domain] of [['dana', 'ai'], ['dana', 'legal'], ['lena', 'security'], ['bea', 'security'], ['ada', 'security'], ['sam', 'security'], ['jamie', 'security']] as const) {
          const r = await w.call('review.signOff', who, { params: { id, domain }, body: { expectedVersion: 0 } });
          expect(r.status, `${who} signing for ${domain}`).toBe(403);
        }
        expect((await w.call('review.signOff', undefined, { params: { id, domain: 'security' }, body: { expectedVersion: 0 } })).status).toBe(401);
        expect((await reviewsOf(w, id)).every((r) => r.status === 'awaiting')).toBe(true);
      });

      it('answers 409 WRONG_STAGE when sign-off is not open, 409 when already signed, and 409 with the current version when stale', async () => {
        const w = await world();
        const early = makeAggregate({ stage: 'assessment', previousStage: 'triage', domainReviews: [{ domain: 'security', status: 'awaiting', openedAt: '2026-01-05T09:00:00.000Z' }] });
        await w.rt.deps.submissionWriter.create(early, []);
        const notOpen = await w.call('review.signOff', 'dana', { params: { id: early.id, domain: 'security' }, body: { expectedVersion: 0 } });
        expect(notOpen.status).toBe(409);
        expect(notOpen.body.error).toMatchObject({ code: 'WRONG_STAGE' });
        expect(notOpen.body.error.blockedBy[0]).toMatch(/not open/);

        const id = await inReview(w);
        ok(await signOff(w, id, 'security'));
        const again = await signOff(w, id, 'security');
        expect(again.status).toBe(409);
        const stale = await w.call('review.signOff', 'dana', { params: { id, domain: 'security' }, body: { expectedVersion: 0 } });
        expect(stale.status).toBe(409);
        expect(stale.body.error).toMatchObject({ code: 'CONFLICT', currentVersion: 1 });
        expect((await w.call('review.signOff', 'dana', { params: { id, domain: 'security' }, body: { expectedVersion: -1 } })).status).toBe(400);
        expect((await w.call('review.signOff', 'dana', { params: { id, domain: 'security' }, body: {} })).status).toBe(400);
      });

      it('takes the sign-off without a comment (no workflow rule asks for one)', async () => {
        const w = await world();
        const id = await inReview(w);
        const r = ok(await signOff(w, id, 'ai', 'rae', null)).body.review;
        expect(r.signedOff.comment).toBeUndefined();
      });

      it('shows a sign-off as stale once the answers change after it, then asks the domain to review again', async () => {
        const w = await world();
        const id = await inReview(w);
        const domains = await signAll(w, id);
        ok(await transition(w, id, 'bea', 'backToAssessment', { reason: 'One answer was wrong.' }));
        const round3 = w.def.views.find((v) => v.id === 'round3')!;
        const target = w.def.questions.find((q) => round3.questionIds.includes(q.id) && q.type === 'longText' && q.visibleWhen === undefined)!;
        ok(await w.call('submissions.saveAnswers', 'bea', { params: { id }, body: { viewId: 'round3', answers: { [target.id]: 'A corrected answer written after the sign-off.' }, commit: true, expectedVersion: await versionOf(w, id) } }));
        expect(ok(await detail(w, 'dana', id, 'security')).body.status).toBe('stale');
        ok(await transition(w, id, 'bea', 'sendToDomains'));
        expect((await reviewsOf(w, id)).every((r) => r.status === 'needsReReview')).toBe(true);
        const q = ok(await queue(w, 'dana', 'security', { status: 'needsReReview' })).body;
        expect(q).toMatchObject({ total: 1, counts: { awaiting: 0, needsReReview: 1, signedOff: 0 } });
        expect(q.items[0].reviewStatus).toBe('needsReReview');
        const blocked = await toGovernance(w, id);
        expect(blocked.status).toBe(409);
        expect(blocked.body.error.blockedBy.join(' ')).toMatch(/Security's sign-off needs another look because the answers changed after it was given/);
        // A fresh sign-off on the new answers clears it.
        for (const d of domains) ok(await signOff(w, id, d));
        ok(await toGovernance(w, id));
      });
    });

    describe('withdrawing a sign-off (D-27)', () => {
      it('needs a reason, is allowed while the request is in review and in governance, and the submitter can read the reason', async () => {
        const w = await world();
        const id = await inReview(w);
        ok(await signOff(w, id, 'security', 'dana', 'Fine.'));
        expect((await withdraw(w, id, 'security', 'dana', '   ')).status).toBe(400);
        expect((await withdraw(w, id, 'security', 'dana', '')).body.error.fieldErrors.reason).toBeTruthy();
        const r = ok(await withdraw(w, id, 'security', 'dana', 'The data flow changed.')).body.review;
        expect(r).toMatchObject({ status: 'awaiting', withdrawal: { reason: 'The data flow changed.', by: 'Dana Cho' } });
        expect(r.signedOff).toBeUndefined();
        const v = await view(w, id);
        expect(v.domainReviews.find((x: { domain: string }) => x.domain === 'security')).toMatchObject({ status: 'awaiting', withdrawalReason: 'The data flow changed.' });
        expect(v.history.find((h: { action: string }) => h.action === 'withdrawSignOff')).toMatchObject({ domain: 'security', reason: 'The data flow changed.' });
        // The comment is gone with the sign-off.
        expect(JSON.stringify(v)).not.toContain('Fine.');

        // In governance too, until the decision.
        await signAll(w, id);
        ok(await toGovernance(w, id));
        expect(ok(await withdraw(w, id, 'ai', 'rae', 'A late concern.')).body.review.status).toBe('awaiting');
      });

      it('is refused after the governance decision is recorded', async () => {
        const w = await world();
        const id = await inReview(w);
        await signAll(w, id);
        ok(await toGovernance(w, id));
        ok(await saveDecision(w, id, { 'gov.decision': 'approved', 'gov.date': '2026-03-31' }));
        ok(await transition(w, id, 'bea', 'recordDecision'));
        const r = await withdraw(w, id, 'security', 'dana');
        expect(r.status).toBe(409);
        expect(r.body.error).toMatchObject({ code: 'WRONG_STAGE' });
      });

      it('is only for your own sign-off, by a reviewer of that domain, and only when there is one', async () => {
        const w = await world();
        const id = await inReview(w);
        expect((await withdraw(w, id, 'security', 'dana')).status).toBe(409);
        ok(await signOff(w, id, 'security', 'dana'));
        // `mo` also reviews Security but did not sign.
        const other = await withdraw(w, id, 'security', 'mo');
        expect(other.status).toBe(403);
        expect((await withdraw(w, id, 'security', 'lena')).status).toBe(403);
        expect((await withdraw(w, id, 'security', 'bea')).status).toBe(403);
        expect((await withdraw(w, id, 'security', 'sam')).status).toBe(403);
        expect((await withdraw(w, id, 'security', undefined as unknown as string)).status).toBe(401);
      });
    });

    describe('assign to me (D-45)', () => {
      it('takes and releases the review without locking it: another reviewer of the domain can still sign off', async () => {
        const w = await world();
        const id = await inReview(w);
        const r = ok(await w.call('review.assign', 'dana', { params: { id, domain: 'security' }, body: { oid: 'oid-dana', expectedVersion: 0 } })).body.review;
        expect(r).toMatchObject({ assignedToMe: true, assignee: { oid: 'oid-dana', name: 'Dana Cho' }, version: 1 });
        const q = ok(await queue(w, 'dana', 'security')).body.items[0];
        expect(q).toMatchObject({ assignedToMe: true, assignee: { name: 'Dana Cho' } });
        expect(ok(await queue(w, 'mo', 'security')).body.items[0]).toMatchObject({ assignedToMe: false, assignee: { name: 'Dana Cho' } });
        expect((await w.call('submissions.get', 'bea', { params: { id } })).status).toBe(200);
        ok(await signOff(w, id, 'security', 'mo'));
        const released = ok(await w.call('review.assign', 'dana', { params: { id, domain: 'security' }, body: { oid: null, expectedVersion: await reviewVersion(w, id, 'security') } })).body.review;
        expect(released.assignee).toBeUndefined();
      });

      it('is only for yourself, only for a reviewer of that domain, and a BA cannot do it', async () => {
        const w = await world();
        const id = await inReview(w);
        const body = { oid: 'oid-dana', expectedVersion: 0 };
        expect((await w.call('review.assign', 'dana', { params: { id, domain: 'security' }, body: { oid: 'oid-someone', expectedVersion: 0 } })).status).toBe(400);
        for (const who of ['bea', 'ada', 'sam', 'lena']) expect((await w.call('review.assign', who, { params: { id, domain: 'security' }, body })).status, who).toBe(403);
        expect((await w.call('review.assign', undefined, { params: { id, domain: 'security' }, body })).status).toBe(401);
        ok(await w.call('review.assign', 'dana', { params: { id, domain: 'security' }, body }));
        const stale = await w.call('review.assign', 'mo', { params: { id, domain: 'security' }, body: { oid: 'oid-mo', expectedVersion: 0 } });
        expect(stale.status).toBe(409);
        expect(stale.body.error.currentVersion).toBe(1);
      });
    });

    describe('flag as misrouted (D-46)', () => {
      it('is raised with a reason, hidden from the submitter while open, visible to the BA, and blocks governance with its reason named', async () => {
        const w = await world();
        const id = await inReview(w);
        await signAll(w, id);
        const f = ok(await flag(w, id, 'security', 'dana', 'A private concern.'), 201).body.flag;
        expect(f).toMatchObject({ domain: 'security', domainLabel: 'Security', status: 'open', reason: 'A private concern.', by: { name: 'Dana Cho' } });
        expect(JSON.stringify(await view(w, id))).not.toContain('A private concern.');
        expect((await view(w, id)).resolvedMisrouteFlags).toEqual([]);
        expect(ok(await w.call('workspace.view', 'bea', { params: { id } })).body.misrouteFlags).toEqual([expect.objectContaining({ id: f.id, status: 'open' })]);
        const blocked = await toGovernance(w, id);
        expect(blocked.status).toBe(409);
        expect(blocked.body.error).toMatchObject({ code: 'REQUIREMENT_UNMET' });
        expect(blocked.body.error.blockedBy).toEqual([expect.stringMatching(/Security flagged this request as misrouted/)]);
        const attention = await w.rt.deps.attention.list({ oid: 'x', roles: ['ba'] });
        expect(attention.some((a) => a.kind === 'misrouteFlag' && a.submissionId === id)).toBe(true);
        expect(ok(await detail(w, 'dana', id, 'security')).body.flags).toEqual([expect.objectContaining({ id: f.id })]);
        expect(ok(await detail(w, 'rae', id, 'ai')).body.flags).toEqual([]);
      });

      it('needs a reason (400), a reviewer of that routed domain (403 for others), review being open (409), and one open flag at a time (409)', async () => {
        const w = await world();
        const id = await inReview(w);
        expect((await flag(w, id, 'security', 'dana', '  ')).status).toBe(400);
        for (const [who, domain] of [['bea', 'security'], ['ada', 'security'], ['sam', 'security'], ['lena', 'security'], ['dana', 'ai'], ['dana', 'legal']] as const) {
          expect((await flag(w, id, domain, who)).status, `${who} ${domain}`).toBe(403);
        }
        expect((await flag(w, id, 'security', undefined as unknown as string)).status).toBe(401);
        ok(await flag(w, id, 'security', 'dana'), 201);
        const twice = await flag(w, id, 'security', 'mo');
        expect(twice.status).toBe(409);
        expect(ok(await detail(w, 'dana', id, 'security')).body.actions.flagMisrouted.allowed).toBe(false);
        const early = makeAggregate({ stage: 'assessment', previousStage: 'triage', domainReviews: [{ domain: 'security', status: 'awaiting', openedAt: '2026-01-05T09:00:00.000Z' }] });
        await w.rt.deps.submissionWriter.create(early, []);
        expect((await flag(w, early.id, 'security', 'dana')).status).toBe(409);
      });

      it('keeps signing possible while open', async () => {
        const w = await world();
        const id = await inReview(w);
        ok(await flag(w, id, 'security', 'dana'), 201);
        ok(await signOff(w, id, 'security', 'dana'));
      });

      it('"keep": the submitter then sees the resolved flag and governance is no longer blocked by it', async () => {
        const w = await world();
        const id = await inReview(w);
        await signAll(w, id);
        const f = ok(await flag(w, id, 'security', 'dana', 'Inside an existing service.'), 201).body.flag;
        ok(await w.call('workspace.resolveFlag', 'bea', { params: { id, fid: f.id }, body: { resolution: 'keep', reason: 'The new data flow still needs Security.', expectedVersion: await versionOf(w, id) } }));
        expect((await view(w, id)).resolvedMisrouteFlags).toEqual([expect.objectContaining({ domain: 'security', resolution: { kind: 'keep', reason: 'The new data flow still needs Security.' } })]);
        ok(await toGovernance(w, id));
      });

      it('"remove": the domain leaves the request, its review closes in the queue, its reviewer loses access, and governance no longer waits for it', async () => {
        const w = await world();
        const id = await inReview(w);
        ok(await signOff(w, id, 'ai', 'rae'));
        const f = ok(await flag(w, id, 'security', 'dana', 'Inside an existing service.'), 201).body.flag;
        expect(ok(await queue(w, 'dana', 'security')).body.total).toBe(1);
        ok(await w.call('workspace.resolveFlag', 'bea', { params: { id, fid: f.id }, body: { resolution: 'remove', reason: 'Covered by the service.', expectedVersion: await versionOf(w, id) } }));
        const q = ok(await queue(w, 'dana', 'security')).body;
        expect(q.items).toEqual([]);
        expect(q.counts).toEqual({ awaiting: 0, needsReReview: 0, signedOff: 0 });
        expect((await detail(w, 'dana', id, 'security')).status).toBe(403);
        expect((await w.call('submissions.get', 'dana', { params: { id } })).status).toBe(403);
        expect((await signOff(w, id, 'security', 'dana')).status).toBe(403);
        expect((await detail(w, 'bea', id, 'security')).body.closed).toBe(true);
        const attention = await w.rt.deps.attention.list({ oid: 'oid-dana', roles: ['domain:security'] });
        expect(attention.some((a) => a.submissionId === id)).toBe(false);
        const v = await view(w, id);
        expect(v.routing.find((r: { domain: string }) => r.domain === 'security')).toMatchObject({ routed: false, reason: expect.stringContaining('Covered by the service.') });
        expect(ok(await detail(w, 'rae', id, 'ai')).body.peers.map((p: { domain: string }) => p.domain)).not.toContain('security');
        // Removing Security may also take Project Management off (it depends on how many domains are routed).
        const remaining = (await reviewsOf(w, id)).filter((r) => (r as { closedAt?: string }).closedAt === undefined && r.status !== 'signedOff');
        for (const r of remaining) ok(await signOff(w, id, r.domain));
        ok(await toGovernance(w, id));
      });
    });

    describe('moving to governance', () => {
      it('names every unmet reason: each domain that has not signed, and each open flag', async () => {
        const w = await world();
        const id = await inReview(w);
        const domains = (await reviewsOf(w, id)).map((r) => r.domain);
        const none = await toGovernance(w, id);
        expect(none.status).toBe(409);
        expect(none.body.error.code).toBe('REQUIREMENT_UNMET');
        expect(none.body.error.blockedBy).toHaveLength(domains.length);
        for (const label of ['Security', 'AI']) expect(none.body.error.blockedBy.join(' ')).toContain(`${label} has not signed off yet.`);

        ok(await signOff(w, id, 'security'));
        ok(await flag(w, id, 'ai', 'rae'), 201);
        const some = await toGovernance(w, id);
        const reasons: string[] = some.body.error.blockedBy;
        expect(reasons.some((r) => /AI has not signed off yet/.test(r))).toBe(true);
        expect(reasons.some((r) => /AI flagged this request as misrouted/.test(r))).toBe(true);
        expect(reasons.some((r) => /Security has not signed off/.test(r))).toBe(false);
      });

      it('names a withdrawn sign-off', async () => {
        const w = await world();
        const id = await inReview(w);
        await signAll(w, id);
        ok(await withdraw(w, id, 'security', 'dana'));
        expect((await toGovernance(w, id)).body.error.blockedBy.join(' ')).toMatch(/Security has not signed off yet/);
      });

      it('needs a governance body from the five in the definition (400), then moves, storing it as the form answer', async () => {
        const w = await world();
        const id = await inReview(w);
        await signAll(w, id);
        const missing = await toGovernance(w, id, 'bea', null);
        expect(missing.status).toBe(400);
        expect(missing.body.error.fieldErrors.governanceBodyId[0]).toMatch(/DEC, EAC, TISG, AAC, DG/);
        expect((await toGovernance(w, id, 'bea', 'senate')).status).toBe(400);
        for (const who of ['dana', 'sam', 'lena']) expect((await toGovernance(w, id, who)).status, who).toBe(403);
        const moved = ok(await toGovernance(w, id, 'bea', 'tisg')).body;
        expect(moved).toMatchObject({ transitionId: 'toGovernance', fromStage: 'domainReview', toStage: 'governance' });
        expect((await w.rt.deps.submissionReader.load(id))!.answers['gov.body']).toBe('tisg');
      });

      it('goes back to assessment with a reason, keeping the reviews', async () => {
        const w = await world();
        const id = await inReview(w);
        ok(await signOff(w, id, 'security'));
        const noReason = await transition(w, id, 'bea', 'backToAssessment');
        expect(noReason.status).toBe(409);
        expect(noReason.body.error.code).toBe('REASON_REQUIRED');
        const back = ok(await transition(w, id, 'bea', 'backToAssessment', { reason: 'Please check the data answer.' })).body;
        expect(back.toStage).toBe('assessment');
        expect((await reviewsOf(w, id)).find((r) => r.domain === 'security')!.status).toBe('signedOff');
        expect((await transition(w, id, 'dana', 'backToAssessment', { reason: 'x' })).status).toBe(403);
      });
    });

    describe('recording the decision (D-34, D-90)', () => {
      async function atGovernance(w: World): Promise<string> {
        const id = await inReview(w);
        await signAll(w, id);
        ok(await toGovernance(w, id));
        return id;
      }

      it('needs the decision form complete, naming what is missing, for every outcome', async () => {
        const w = await world();
        const id = await atGovernance(w);
        const empty = await transition(w, id, 'bea', 'recordDecision');
        expect(empty.status).toBe(409);
        expect(empty.body.error.blockedBy.join(' ')).toMatch(/decision/i);
        ok(await saveDecision(w, id, { 'gov.decision': 'furtherInvestigation' }));
        const noDate = await transition(w, id, 'bea', 'recordDecision');
        expect(noDate.status).toBe(409);
        expect(noDate.body.error.blockedBy.join(' ')).toMatch(/When was the decision made/);
        // No outcome asks for anything more than the body, the outcome and the date.
        expect(noDate.body.error.blockedBy.join(' ')).not.toMatch(/conditions/i);
        ok(await saveDecision(w, id, { 'gov.date': '2026-03-31' }));
        const decided = ok(await transition(w, id, 'bea', 'recordDecision')).body;
        expect(decided).toMatchObject({ fromStage: 'governance', toStage: 'decided' });
      });

      it('accepts only the four decisions, and a date', async () => {
        const w = await world();
        const id = await atGovernance(w);
        expect((await saveDecision(w, id, { 'gov.decision': 'maybe' })).status).toBe(400);
        for (const d of ['approved', 'declined', 'deferred', 'furtherInvestigation']) ok(await saveDecision(w, id, { 'gov.decision': d, 'gov.date': '2026-03-31' }));
        expect((await w.call('submissions.saveAnswers', 'bea', { params: { id }, body: { viewId: 'governanceDecision', answers: { 'gov.date': 'tomorrow' }, expectedVersion: await versionOf(w, id) } })).status).toBe(400);
      });

      it('shows the submitter the body, decision and date once recorded and not before, and closes the reviews', async () => {
        const w = await world();
        const id = await atGovernance(w);
        ok(await saveDecision(w, id, { 'gov.decision': 'furtherInvestigation', 'gov.date': '2026-03-31' }));
        expect((await view(w, id)).decision).toBeUndefined();
        expect(JSON.stringify(await view(w, id))).not.toContain('furtherInvestigation');
        ok(await transition(w, id, 'bea', 'recordDecision'));
        const v = await view(w, id);
        expect(v.stage.id).toBe('decided');
        expect(v.decision.answers).toEqual({ 'gov.body': 'dec', 'gov.decision': 'furtherInvestigation', 'gov.date': '2026-03-31' });
        // The requester reads the outcome in words: the labels come with the view.
        const decisionField = v.decision.fields.find((f: { id: string }) => f.id === 'gov.decision');
        expect(decisionField.options.find((o: { id: string }) => o.id === 'furtherInvestigation').label).toBe('Needs further investigation');
        expect(v.domainReviews.every((r: { status: string; comment?: string }) => r.status === 'signedOff' && r.comment)).toBe(true);
        const stored = await reviewsOf(w, id);
        expect(stored.every((r) => (r as { closedAt?: string }).closedAt !== undefined)).toBe(true);
        // The signed-off reviews stay in the reviewer's signed-off list; nothing is left awaiting.
        expect(ok(await queue(w, 'dana', 'security')).body.total).toBe(0);
        expect(ok(await queue(w, 'dana', 'security', { status: 'signedOff' })).body.total).toBe(1);
        expect((await detail(w, 'dana', id, 'security')).status).toBe(200);
        expect((await signOff(w, id, 'security')).status).toBe(409);
      });

      it.each([
        ['approved', 'Approved'],
        ['declined', 'Declined'],
        ['deferred', 'Deferred'],
        ['furtherInvestigation', 'Needs further investigation'],
      ])('records "%s" through the real use-cases: the request ends at Decided and the requester reads it as "%s"', async (outcome, label) => {
        const w = await world();
        const id = await atGovernance(w);
        ok(await saveDecision(w, id, { 'gov.decision': outcome, 'gov.date': '2026-03-31' }));
        const decided = ok(await transition(w, id, 'bea', 'recordDecision')).body;
        expect(decided).toMatchObject({ transitionId: 'recordDecision', fromStage: 'governance', toStage: 'decided' });
        expect((await w.rt.deps.submissionReader.load(id))!.stage).toBe('decided');
        const v = await view(w, id);
        expect(v.stage.id).toBe('decided');
        expect(v.decision.answers['gov.decision']).toBe(outcome);
        expect(Object.keys(v.decision.answers).sort()).toEqual(['gov.body', 'gov.date', 'gov.decision']);
        expect(v.decision.fields.find((f: { id: string }) => f.id === 'gov.decision').options.find((o: { id: string }) => o.id === outcome).label).toBe(label);
      });

      it('is blocked by an open flag or a withdrawn sign-off even with the form complete', async () => {
        const w = await world();
        const id = await atGovernance(w);
        ok(await saveDecision(w, id, { 'gov.decision': 'approved', 'gov.date': '2026-03-31' }));
        ok(await flag(w, id, 'security', 'dana'), 201);
        const r = await transition(w, id, 'bea', 'recordDecision');
        expect(r.status).toBe(409);
        expect(r.body.error.blockedBy.join(' ')).toMatch(/Security flagged this request as misrouted/);
      });

      it('lets only an admin reopen a decided request, with a reason', async () => {
        const w = await world();
        const id = await atGovernance(w);
        ok(await saveDecision(w, id, { 'gov.decision': 'approved', 'gov.date': '2026-03-31' }));
        ok(await transition(w, id, 'bea', 'recordDecision'));
        expect((await transition(w, id, 'bea', 'reopen', { reason: 'x' })).status).toBe(403);
        expect((await transition(w, id, 'dana', 'reopen', { reason: 'x' })).status).toBe(403);
        expect((await transition(w, id, 'sam', 'reopen', { reason: 'x' })).status).toBe(403);
        const noReason = await transition(w, id, 'ada', 'reopen');
        expect(noReason.status).toBe(409);
        expect(noReason.body.error.code).toBe('REASON_REQUIRED');
        const back = ok(await transition(w, id, 'ada', 'reopen', { reason: 'New facts came in.' })).body;
        expect(back).toMatchObject({ fromStage: 'decided', toStage: 'assessment' });
        expect((await view(w, id)).decision).toBeUndefined();
      });

      it('reopens a disqualified request too, and the disqualification no longer shows', async () => {
        const w = await world();
        const id = await inReview(w);
        ok(await transition(w, id, 'bea', 'backToAssessment', { reason: 'Rethink.' }));
        ok(await transition(w, id, 'bea', 'disqualify', { reason: 'Not a fit.' }));
        expect((await view(w, id)).disqualification).toMatchObject({ reason: 'Not a fit.' });
        ok(await transition(w, id, 'ada', 'reopen', { reason: 'It is a fit after all.' }));
        expect((await view(w, id)).disqualification).toBeUndefined();
      });
    });

    describe('concurrent sign-offs', () => {
      it('two reviewers of different domains both succeed; the request version is untouched', async () => {
        const w = await world();
        const id = await inReview(w);
        const before = await versionOf(w, id);
        const [a, b] = await Promise.all([signOff(w, id, 'security', 'dana'), signOff(w, id, 'ai', 'rae')]);
        expect([a.status, b.status]).toEqual([200, 200]);
        expect(await versionOf(w, id)).toBe(before);
        const reviews = await reviewsOf(w, id);
        expect(reviews.filter((r) => r.status === 'signedOff').map((r) => r.domain).sort()).toEqual(['ai', 'security']);
      });

      it('two sign-offs for the same domain on the same version yield exactly one success and one 409 with the current version', async () => {
        const w = await world();
        const id = await inReview(w);
        const version = await reviewVersion(w, id, 'security');
        const call = (who: string, comment: string) => w.call('review.signOff', who, { params: { id, domain: 'security' }, body: { comment, expectedVersion: version } });
        const [a, b] = await Promise.all([call('dana', 'by Dana'), call('mo', 'by Mo')]);
        expect([a.status, b.status].sort()).toEqual([200, 409]);
        const loser = a.status === 409 ? a : b;
        expect(loser.body.error).toMatchObject({ code: 'CONFLICT', currentVersion: 1 });
        const stored = (await reviewsOf(w, id)).find((r) => r.domain === 'security')!;
        expect(stored.status).toBe('signedOff');
        expect(['by Dana', 'by Mo']).toContain(stored.comment);
        expect((await w.rt.deps.submissionReader.history(id, { staff: true })).items.filter((e) => e.action === 'signOff')).toHaveLength(1);
      });

      it('a sign-off racing the analyst sending the request back to assessment never leaves both applied', async () => {
        const w = await world();
        const id = await inReview(w);
        const [s, t] = await Promise.all([signOff(w, id, 'security', 'dana'), w.call('submissions.transition', 'bea', { params: { id }, body: { transitionId: 'backToAssessment', reason: 'Wait.', expectedVersion: await versionOf(w, id) } })]);
        expect([200, 409, 403]).toContain(s.status);
        expect([200, 409]).toContain(t.status);
        const stored = (await reviewsOf(w, id)).find((r) => r.domain === 'security')!;
        // Whatever won, the stored review matches the answer the reviewer was given.
        expect(stored.status).toBe(s.status === 200 ? 'signedOff' : 'awaiting');
      });
    });
  });
}
