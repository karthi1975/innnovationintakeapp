// Records and request pieces the route sweep needs for the BA workspace routes. Each staff persona gets its own
// fresh records, so one persona's write never spends another's version.
import type { Persona } from '@intake/shared/policy/matrix';
import type { SubmissionAggregate } from '@intake/shared/ports/models';
import { syntheticAnswers } from '../../src/local/seed/scenarios/synthetic.ts';
import { makeAggregate } from '../helpers/aggregates.ts';
import type { TestRuntime } from '../helpers/deps.ts';
import { SWEEP_PEOPLE, type Fixtures } from './routeSweep.ts';

type Kind = 'carried' | 'assign' | 'flag' | 'ready' | 'decide' | 'add' | 'clear' | 'kept';
export type WorkspaceSweepWorld = Partial<Record<Persona, Record<Kind, string>>> & { flagIds: Partial<Record<Persona, string>> };

const STAFF = ['ba', 'admin'] as const;

export async function workspaceSweepSetup(rt: TestRuntime): Promise<WorkspaceSweepWorld> {
  const def = (await rt.deps.definitions.getPublished('innovation'))!;
  const facts = syntheticAnswers(def, 'round2');
  const world: WorkspaceSweepWorld = { flagIds: {} };
  for (const persona of STAFF) {
    const base = (over: Partial<SubmissionAggregate>): SubmissionAggregate =>
      makeAggregate({ submitter: { oid: 'oid-owner', name: 'Owner', email: 'o@example.test' }, ...over });
    const carried = base({ stage: 'assessment', previousStage: 'triage', answers: { 'basics.title': 'x', 'basics.usesAI': true } });
    const assign = base({ stage: 'triage', previousStage: 'draft' });
    const flag = base({ stage: 'domainReview', previousStage: 'assessment', reference: `INN-2026-${persona === 'ba' ? '0101' : '0102'}`, domainReviews: [{ domain: 'security', status: 'awaiting', openedAt: '2026-01-05T09:00:00.000Z' }] });
    const ready = base({
      stage: 'assessment',
      previousStage: 'triage',
      answers: { 'basics.title': 'x', ...facts },
      extra: { manualDecisions: { innovation: { routed: false, reason: 'Not a product.', by: persona, at: '2026-01-05T09:00:00.000Z' } } },
    });
    const copy = (over: Partial<SubmissionAggregate>): SubmissionAggregate => base({ stage: 'assessment', previousStage: 'triage', answers: ready.answers, extra: ready.extra, ...over });
    const decideRec = copy({});
    const addRec = copy({});
    const clearRec = copy({ extra: { ...ready.extra, overrides: { security: { routed: false, reason: 'Covered.', by: persona, at: '2026-01-05T09:00:00.000Z' } } } });
    const kept = copy({ extra: { ...ready.extra, routing: { results: [], computedAt: '2026-01-05T09:00:00.000Z', checkKept: [{ questionId: 'route.usesAI', phrase: 'a made-up phrase', answer: 'no', at: '2026-01-05T09:00:00.000Z' }] } } });
    for (const a of [carried, assign, flag, ready, decideRec, addRec, clearRec, kept]) await rt.deps.submissionWriter.create(a, []);
    world[persona] = { carried: carried.id, assign: assign.id, flag: flag.id, ready: ready.id, decide: decideRec.id, add: addRec.id, clear: clearRec.id, kept: kept.id };
    const saved = await rt.deps.submissionWriter.putFlag(
      flag.id,
      { flag: { id: `FLAG${persona}00000000000000000001`, domain: 'security', reason: 'Not ours.', by: { oid: 'x', name: 'Rev' }, at: '2026-01-05T09:00:00.000Z', status: 'open', version: 0 }, expectedVersion: null },
      [],
    );
    world.flagIds[persona] = saved.id;
  }
  void SWEEP_PEOPLE;
  return world;
}

const rec = (w: WorkspaceSweepWorld, p: Persona, k: Kind): string => w[p]?.[k] ?? w.ba![k];
const json = (o: unknown): string => JSON.stringify(o);

export const workspaceFixtures: Fixtures<WorkspaceSweepWorld> = {
  'workspace.queue': () => ({ pathParameters: { typeId: 'innovation', stage: 'triage' } }),
  'workspace.workList': () => ({ pathParameters: { typeId: 'innovation' } }),
  'workspace.assign': (p, w) => ({ pathParameters: { id: rec(w, p, 'assign') }, body: json({ oid: `oid-${p}`, name: p, expectedVersion: 1 }) }),
  'workspace.view': (p, w) => ({ pathParameters: { id: rec(w, p, 'ready') } }),
  'workspace.routingPreview': (p, w) => ({ pathParameters: { id: rec(w, p, 'ready') } }),
  'workspace.confirmCarried': (p, w) => ({ pathParameters: { id: rec(w, p, 'carried') }, body: json({ viewId: 'round2', questionIds: ['fact.usesAI'], expectedVersion: 1 }) }),
  'workspace.routingConfirm': (p, w) => ({ pathParameters: { id: rec(w, p, 'ready') }, body: json({ expectedVersion: 1 }) }),
  'workspace.routingDecide': (p, w) => ({ pathParameters: { id: rec(w, p, 'decide'), domain: 'security' }, body: json({ kind: 'override', routed: true, reason: 'Because.', expectedVersion: 1 }) }),
  // Innovation is decided by hand and not routed in this record, so adding it is valid for every staff persona.
  'workspace.routingAdd': (p, w) => ({ pathParameters: { id: rec(w, p, 'add') }, body: json({ domains: ['innovation'], reason: 'Because.', expectedVersion: 1 }) }),
  'workspace.routingClear': (p, w) => ({ pathParameters: { id: rec(w, p, 'clear'), domain: 'security' }, body: json({ kind: 'override', reason: 'Because.', expectedVersion: 1 }) }),
  'workspace.undo': (p, w) => ({ pathParameters: { id: rec(w, p, 'ready') }, body: json({ reason: 'Because.', expectedVersion: 1 }) }),
  'workspace.dismissKeptCheck': (p, w) => ({ pathParameters: { id: rec(w, p, 'kept'), questionId: 'route.usesAI' } }),
  'workspace.resolveFlag': (p, w) => ({ pathParameters: { id: rec(w, p, 'flag'), fid: w.flagIds[p] ?? w.flagIds.ba! }, body: json({ resolution: 'keep', reason: 'Still needed.', expectedVersion: 1 }) }),
};
