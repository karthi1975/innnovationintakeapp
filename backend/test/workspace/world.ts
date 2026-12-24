// A small world for the workspace tests: people, a way to put a request into a stage through the real routes, and
// a spy over the table so a test can see what the queue read.
import type { AnswerValue, Definition } from '@intake/shared/definitions/types';
import type { AuthContext } from '@intake/shared/ports/models';
import type { CountArgs, ItemTable, QueryArgs } from '../../src/adapters/table/ItemTable.ts';
import { syntheticAnswers } from '../../src/local/seed/scenarios/synthetic.ts';
import { MemoryItemTable } from '../fakes/memoryItemTable.ts';
import { apiFor, PEOPLE, ROUND1_COMPLETE, type ApiResult } from '../helpers/api.ts';
import { buildTestDeps, type TestRuntime } from '../helpers/deps.ts';

const person = (id: string, name: string, roles: string[]): AuthContext => ({ oid: `oid-${id}`, email: `${id}@example.test`, name, roles });

export const PEOPLE_WS: Record<string, AuthContext> = {
  ...PEOPLE,
  ana: person('ana', 'Ana Shah', ['ba']),
  mo: person('mo', 'Mo Tanaka', ['domain:security', 'domain:compliance']),
};

/** Wraps a table and records every read, so a test can assert which index a use-case used. */
export class SpyTable implements ItemTable {
  readonly queries: QueryArgs[] = [];
  readonly counts: CountArgs[] = [];
  readonly gets: string[] = [];
  constructor(private readonly inner: ItemTable) {}
  get: ItemTable['get'] = (key, opts) => {
    this.gets.push(`${key.pk}|${key.sk}`);
    return this.inner.get(key, opts);
  };
  query: ItemTable['query'] = (args) => {
    this.queries.push(args);
    return this.inner.query(args);
  };
  count: ItemTable['count'] = (args) => {
    this.counts.push(args);
    return this.inner.count(args);
  };
  transact: ItemTable['transact'] = (ops) => this.inner.transact(ops);
  increment: ItemTable['increment'] = (key, attr, by) => this.inner.increment(key, attr, by);
  reset(): void {
    this.queries.length = 0;
    this.counts.length = 0;
    this.gets.length = 0;
  }
}

export interface World {
  rt: TestRuntime;
  spy: SpyTable;
  call: ReturnType<typeof apiFor>;
  def: Definition;
}

export async function makeWorld(): Promise<World> {
  const spy = new SpyTable(new MemoryItemTable());
  const rt = await buildTestDeps({ people: PEOPLE_WS, table: spy });
  const def = (await rt.deps.definitions.getPublished('innovation'))!;
  return { rt, spy, call: apiFor(rt.deps), def };
}

export const ok = <T extends ApiResult>(r: T, status = 200): T => {
  if (r.status !== status) throw new Error(`expected ${status}, got ${r.status}: ${JSON.stringify(r.body)}`);
  return r;
};

export const idOf = (r: { body: { view?: { id: string }; submission?: { id: string } } }): string => (r.body.view ?? r.body.submission)!.id;

export const versionOf = async (w: World, id: string): Promise<number> => (await w.rt.deps.submissionReader.load(id))!.version;

/** A submitted request waiting in triage. Round 1 answers can be overridden (e.g. usesAI / involvesPHI). */
export async function submitRequest(w: World, who = 'sam', over: Record<string, AnswerValue> = {}): Promise<{ id: string; version: number }> {
  const d = ok(await w.call('submissions.create', who, { body: { typeId: 'innovation' } }), 201);
  const id = idOf(d);
  const s = ok(await w.call('submissions.saveAnswers', who, { params: { id }, body: { viewId: 'round1', answers: { ...ROUND1_COMPLETE, ...over }, expectedVersion: 1 } }));
  const t = ok(await w.call('submissions.transition', who, { params: { id }, body: { transitionId: 'submit', expectedVersion: s.body.version } }));
  return { id, version: t.body.submission.version as number };
}

/** A BA's answers to a whole view, committed, with the given overrides and skips. */
export async function baAnswers(w: World, id: string, viewId: string, who = 'bea', over: Record<string, AnswerValue> = {}, skip: string[] = []): Promise<number> {
  const r = ok(
    await w.call('submissions.saveAnswers', who, {
      params: { id },
      body: { viewId, answers: syntheticAnswers(w.def, viewId, over, skip), commit: true, expectedVersion: await versionOf(w, id) },
    }),
  );
  return r.body.version as number;
}

export async function transition(w: World, id: string, who: string, transitionId: string, extra: { reason?: string; askedQuestionIds?: string[] } = {}): Promise<ApiResult> {
  return w.call('submissions.transition', who, { params: { id }, body: { transitionId, expectedVersion: await versionOf(w, id), ...extra } });
}

/** A request in assessment: round 2 complete (carried values confirmed through the route), routing facts overridable. */
export async function inAssessment(w: World, over: { round1?: Record<string, AnswerValue>; facts?: Record<string, AnswerValue>; who?: string } = {}): Promise<string> {
  const who = over.who ?? 'bea';
  const { id } = await submitRequest(w, 'sam', over.round1);
  // Carried questions are confirmed (or answered by hand), never skipped silently.
  const carried = ok(await w.call('workspace.view', who, { params: { id } })).body.carried as { targetId: string; viewId: string; status: string }[];
  const round2Carried = carried.filter((c) => c.viewId === 'round2' && c.status === 'suggested' && over.facts?.[c.targetId] === undefined).map((c) => c.targetId);
  if (round2Carried.length > 0) {
    ok(await w.call('workspace.confirmCarried', who, { params: { id }, body: { viewId: 'round2', questionIds: round2Carried, expectedVersion: await versionOf(w, id) } }));
  }
  await baAnswers(w, id, 'round2', who, over.facts ?? {}, round2Carried);
  ok(await transition(w, id, who, 'startAssessment'));
  return id;
}

/** Round 3 answered, routing facts as given, Innovation decided (not routed), routing confirmed: ready for domain review. */
export async function readyForDomains(w: World, over: { round1?: Record<string, AnswerValue>; facts?: Record<string, AnswerValue> } = {}): Promise<string> {
  const id = await inAssessment(w, { ...over, facts: { 'fact.existingServiceScope': false, ...(over.facts ?? {}) } });
  const carried = ok(await w.call('workspace.view', 'bea', { params: { id } })).body.carried as { targetId: string; viewId: string; status: string }[];
  const round3 = carried.filter((c) => c.viewId === 'round3' && c.status === 'suggested').map((c) => c.targetId);
  if (round3.length > 0) ok(await w.call('workspace.confirmCarried', 'bea', { params: { id }, body: { viewId: 'round3', questionIds: round3, expectedVersion: await versionOf(w, id) } }));
  await baAnswers(w, id, 'round3', 'bea', {}, round3);
  ok(
    await w.call('workspace.routingDecide', 'bea', {
      params: { id, domain: 'innovation' },
      body: { kind: 'manual', routed: false, reason: 'Not a new product; a service improvement.', expectedVersion: await versionOf(w, id) },
    }),
  );
  ok(await w.call('workspace.routingConfirm', 'bea', { params: { id }, body: { expectedVersion: await versionOf(w, id) } }));
  return id;
}
