// Request pieces the route sweep needs for the sponsor routes (AS-4). One sponsor exists from the start, so the update and
// history routes have something to point at; only the admin's call succeeds, so versions never move before it.
import type { TestRuntime } from '../helpers/deps.ts';
import type { Fixtures } from './routeSweep.ts';

export interface SponsorSweepWorld {
  sponsorId: string;
}

const json = (o: unknown): string => JSON.stringify(o);
const body = { name: 'Sweep Sponsor', email: 'sweep.sponsor@example.org', department: 'Surgery', title: 'Chief', active: true };

export async function sponsorSweepSetup(rt: TestRuntime): Promise<SponsorSweepWorld> {
  await rt.deps.sponsors.create({ ...body, id: 'SWEEPSPONSOR', email: 'sweep.first@example.org' }, { oid: 'sweep-seed', name: 'Seed' }, '2026-01-01T00:00:00.000Z');
  return { sponsorId: 'SWEEPSPONSOR' };
}

export const sponsorFixtures: Fixtures<SponsorSweepWorld> = {
  'admin.sponsors.create': () => ({ body: json(body) }),
  'admin.sponsors.update': (_p, w) => ({ pathParameters: { sponsorId: w.sponsorId }, body: json({ ...body, email: 'sweep.updated@example.org', expectedVersion: 1 }) }),
  'admin.sponsors.history': (_p, w) => ({ pathParameters: { sponsorId: w.sponsorId } }),
  'admin.settings.intakeContact': () => ({ body: json({ contact: { name: 'Intake team', email: 'intake@example.org' }, expectedVersion: 0 }) }),
};
