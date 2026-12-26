// The IT request type and made-up requests for the routing trial tests.
import { expect } from 'vitest';
import type { RoutingTrialResponse } from '@intake/shared/api/admin';
import type { DefinitionEdit } from '@intake/shared/definitions/edits';
import type { AnswerValue, Condition, Definition } from '@intake/shared/definitions/types';
import type { SubmissionAggregate } from '@intake/shared/ports/models';
import type { ItemTable } from '../../src/adapters/table/ItemTable.ts';
import { FRONT_DOOR_SEED, bootstrapDefinitions } from '../../src/usecases/admin/bootstrap.ts';
import { makeAggregate } from '../helpers/aggregates.ts';
import { makeAdminWorld, ok, type AdminWorld } from './world.ts';

export const T = { typeId: 'itRequest' };
/** Routes nothing by the published rules. */
const NOTHING: Record<string, AnswerValue> = {
  'route.existingService': 'yes',
  'route.agreement': 'no',
  'route.newDesign': 'no',
  'route.nonPublicData': 'no',
  'route.application': 'no',
  'route.newProduct': 'no',
  'route.usesAI': 'no',
  'route.safety': 'no',
  'route.effort': 'le80',
  'basics.involvesPHI': 'no',
};
export const answerIn = (q: string, ...options: string[]): Condition => ({ in: [{ answer: q }, options] });

export async function world(table?: ItemTable) {
  const w: AdminWorld = await makeAdminWorld(table);
  await bootstrapDefinitions({ definitions: w.rt.deps.definitions, store: w.rt.deps.definitionStore }, FRONT_DOOR_SEED);
  let n = 0;
  const plant = async (answers: Record<string, AnswerValue | undefined> = {}, over: Partial<SubmissionAggregate> = {}): Promise<string> => {
    n += 1;
    const at = new Date(Date.parse('2026-02-01T00:00:00.000Z') + n * 60_000).toISOString();
    const all = Object.fromEntries(Object.entries({ ...NOTHING, ...answers }).filter((e): e is [string, AnswerValue] => e[1] !== undefined));
    const agg = makeAggregate({
      typeId: 'itRequest',
      stage: 'triage',
      stageEnteredAt: at,
      title: `Request ${n}`,
      reference: `ITR-2026-${String(n).padStart(4, '0')}`,
      answers: all,
      ...over,
    });
    if ('reference' in over && over.reference === undefined) delete agg.reference;
    await w.rt.deps.submissionWriter.create(agg, []);
    return agg.id;
  };
  const revision = async (typeId = 'itRequest'): Promise<number> => (await w.rt.deps.definitionStore.getDraft(typeId))?.revision ?? 0;
  const open = async () => ok(await w.call('admin.draft.open', 'ada', { params: T }), 201);
  const edit = async (e: DefinitionEdit) => ok(await w.call('admin.draft.edit', 'ada', { params: T, body: { baseRevision: await revision(), edit: e } }));
  const rule = (domain: string, when: Condition) => edit({ op: 'update', collection: 'routingRule', id: domain, set: { when } });
  /** Writes the draft past the editor's checks, for a draft no edit can make. */
  const force = async (fn: (d: Definition) => void) => {
    const draft = (await w.rt.deps.definitionStore.getDraft('itRequest'))!;
    fn(draft.body);
    await w.rt.deps.definitionStore.saveDraft(draft, draft.revision);
  };
  const call = (query: Record<string, string> = {}, who: string | undefined = 'ada', params = T) => w.call('admin.draft.routingTrial', who, { params, query });
  const trial = async (query: Record<string, string> = {}): Promise<RoutingTrialResponse> => {
    const r = ok(await call(query)).body as RoutingTrialResponse;
    // Always true, whatever was tried: the counts and the list say the same.
    for (const p of r.perDomain)
      expect(p.after - p.before, p.domain).toBe(r.changed.filter((c) => c.added.includes(p.domain)).length - r.changed.filter((c) => c.removed.includes(p.domain)).length);
    expect(r.changed.length + r.undecided).toBeLessThanOrEqual(r.tried);
    return r;
  };
  const count = (r: RoutingTrialResponse, domain: string) => r.perDomain.find((p) => p.domain === domain);
  return { w, plant, open, edit, rule, force, call, trial, count, revision };
}
export type World = Awaited<ReturnType<typeof world>>;
