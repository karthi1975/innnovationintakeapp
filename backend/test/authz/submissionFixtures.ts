// Records and request pieces the route sweep needs for the submitter API routes.
import { PERSONAS, type Persona } from '@intake/shared/policy/matrix';
import type { SubmissionAggregate } from '@intake/shared/ports/models';
import { makeAggregate } from '../helpers/aggregates.ts';
import type { TestRuntime } from '../helpers/deps.ts';
import { aiFixtures, aiSweepSetup, type AiSweepWorld } from '../ai/sweepFixtures.ts';
import { staffFixtures, staffSweepSetup, type StaffSweepWorld } from '../ai/staffSweepFixtures.ts';
import { SWEEP_PEOPLE, type Fixtures } from './routeSweep.ts';
import { adminFixtures, type AdminSweepWorld } from './adminFixtures.ts';
import { attachmentsFixtures, attachmentsSweepSetup, type AttachmentSweepWorld } from './attachmentsFixtures.ts';
import { doorsFixtures, doorsSweepSetup, type DoorSweepWorld } from './doorsFixtures.ts';
import { reviewFixtures, reviewSweepSetup, type ReviewSweepWorld } from './reviewFixtures.ts';
import { similarFixtures, similarSweepSetup, type SimilarSweepWorld } from './similarFixtures.ts';
import { sponsorFixtures, sponsorSweepSetup, type SponsorSweepWorld } from './sponsorFixtures.ts';
import { workspaceFixtures, workspaceSweepSetup, type WorkspaceSweepWorld } from './workspaceFixtures.ts';

export interface World {
  /** In domain review, owned by `submitterOwn`, with a Security review opened and a reference. */
  record: string;
  reference: string;
  /** A closed request owned by each persona who can own one. */
  closedOf: Partial<Record<Persona, string>>;
  /** An AI job and suggestions on `record`. */
  ai: AiSweepWorld;
  /** Fresh records per staff persona for the BA workspace routes. */
  workspace: WorkspaceSweepWorld;
  /** Where the admin routes' draft revision stands (T15). */
  admin: AdminSweepWorld;
  /** One request in domain review per review route (T21). */
  review: ReviewSweepWorld;
  /** One request of the door test type, with door requirements of every kind (D07). */
  doors: DoorSweepWorld;
  /** Files on `record`, per persona (T25). */
  attachments: AttachmentSweepWorld;
  /** A draft score, summary and follow-up proposals, with a record per persona who may decide them (T23). */
  staff: StaffSweepWorld;
  /** One approved sponsor for the update and history routes (AS-4). */
  sponsors: SponsorSweepWorld;
  /** Retrieval wired, and a second request with a Security review for the similar-requests routes (IR-A8). */
  similar: SimilarSweepWorld;
}

export async function setup(rt: TestRuntime): Promise<World> {
  const record = makeAggregate({
    id: 'SWEEPRECORD0000000000000001',
    stage: 'domainReview',
    previousStage: 'assessment',
    reference: 'INN-2026-0001',
    submitter: { oid: SWEEP_PEOPLE.submitterOwn.oid, name: 'submitterOwn', email: 'o@example.test' },
    domainReviews: [{ domain: 'security', status: 'awaiting', openedAt: '2026-01-05T09:00:00.000Z' }],
  });
  await rt.deps.submissionWriter.create(record, []);
  const closedOf: World['closedOf'] = {};
  for (const persona of PERSONAS) {
    if (persona === 'unauthenticated' || persona === 'submitterOther') continue;
    const agg: SubmissionAggregate = makeAggregate({
      stage: 'decided',
      previousStage: 'governance',
      submitter: { oid: SWEEP_PEOPLE[persona].oid, name: persona, email: `${persona}@example.test` },
    });
    await rt.deps.submissionWriter.create(agg, []);
    closedOf[persona] = agg.id;
  }
  return { record: record.id, reference: 'INN-2026-0001', closedOf, ai: await aiSweepSetup(rt, record.id), workspace: await workspaceSweepSetup(rt), admin: { revision: 1 }, review: await reviewSweepSetup(rt), doors: await doorsSweepSetup(rt), attachments: await attachmentsSweepSetup(rt, record.id), staff: await staffSweepSetup(rt), sponsors: await sponsorSweepSetup(rt), similar: await similarSweepSetup(rt) };
}

export const fixtures: Fixtures<World> = {
  ...Object.fromEntries(Object.entries(workspaceFixtures).map(([id, f]) => [id, (p: Persona, w: World) => f(p, w.workspace)])),
  ...Object.fromEntries(Object.entries(adminFixtures).map(([id, f]) => [id, (p: Persona, w: World) => f(p, w.admin)])),
  ...Object.fromEntries(Object.entries(reviewFixtures).map(([id, f]) => [id, (p: Persona, w: World) => f(p, w.review)])),
  ...Object.fromEntries(Object.entries(doorsFixtures).map(([id, f]) => [id, (p: Persona, w: World) => f(p, w.doors)])),
  ...Object.fromEntries(Object.entries(attachmentsFixtures).map(([id, f]) => [id, (p: Persona, w: World) => f(p, w.attachments)])),
  ...Object.fromEntries(Object.entries(staffFixtures).map(([id, f]) => [id, (p: Persona, w: World) => f(p, { ...w.staff, record: w.record })])),
  ...Object.fromEntries(Object.entries(sponsorFixtures).map(([id, f]) => [id, (p: Persona, w: World) => f(p, w.sponsors)])),
  ...Object.fromEntries(Object.entries(similarFixtures).map(([id, f]) => [id, (p: Persona, w: World) => f(p, { ...w.similar, record: w.record })])),
  ...aiFixtures((w) => w.record),
  // The record is on version 1, so the admin's call is refused with 409 (already there): the sweep accepts the matrix's "with reason" 409.
  'admin.submissions.upgrade': (_p, w) => ({ pathParameters: { id: w.record }, body: JSON.stringify({ toVersion: 1, reason: 'sweep', expectedVersion: 1 }) }),
  'types.getDefinition': () => ({ pathParameters: { typeId: 'innovation', version: '1' } }),
  'submissions.create': () => ({ body: JSON.stringify({ typeId: 'innovation' }) }),
  'submissions.listMine': () => ({ queryStringParameters: { scope: 'mine' } }),
  'submissions.byReference': (_p, w) => ({ pathParameters: { ref: w.reference } }),
  'submissions.get': (_p, w) => ({ pathParameters: { id: w.record } }),
  'audit.exports': (_p, w) => ({ body: JSON.stringify({ scope: 'request', format: 'pdf', submissionId: w.record }) }),
  'submissions.history': (_p, w) => ({ pathParameters: { id: w.record } }),
  'submissions.seen': (p, w) => ({ pathParameters: { id: w.closedOf[p] ?? w.record }, body: '{}' }),
  'submissions.saveAnswers': (_p, w) => ({
    pathParameters: { id: w.record },
    body: JSON.stringify({ viewId: 'round1', answers: { 'basics.title': 'x' }, expectedVersion: 1 }),
  }),
  'submissions.transition': (p, w) => ({
    pathParameters: { id: w.record },
    // Staff can run requestInfo (wrong stage here, so 409); the owner's step is submit.
    body: JSON.stringify({ transitionId: p === 'ba' || p === 'admin' ? 'requestInfo' : 'submit', expectedVersion: 1 }),
  }),
};

