// LOCAL_ITR_ROUTING_AI (ARCH ai-routing-adds RA-10): the seed carries the routingAdds task only when the switch is on.
// In-memory table, no AI client, no network: the job queue is replaced by a recorder, so nothing runs.
import { describe, expect, it } from 'vitest';
import { buildTestDeps } from '../../../../test/helpers/deps.ts';
import type { HandlerDeps } from '../../../http/types.ts';
import { frontDoorSeed } from '../../../usecases/admin/bootstrap.ts';
import { runTransition, saveAnswers } from '../../../usecases/submissions/index.ts';
import { PERSONAS } from '../../personas.ts';
import { runSeed } from '../index.ts';
import { E1_FINISH_ANSWERS, frontDoorExample } from './examples.ts';

const sam = (() => {
  const p = PERSONAS.find((x) => x.id === 'sam-ortiz')!;
  return { ...p.auth, roles: [...p.auth.roles] };
})();

/** Seeds, then sends E1 with a recording queue. Returns the published task kinds and the messages queued by Send. */
async function sendE1(itrRoutingAi: boolean) {
  const rt = await buildTestDeps({ bootstrap: false });
  await runSeed(rt.deps, undefined, { profile: 'frontDoor', itrRoutingAi });
  const queued: unknown[] = [];
  const deps: HandlerDeps = { ...rt.deps, jobQueue: { enqueue: async (m) => void queued.push(m) } };
  const spec = frontDoorExample('E1');
  const page = await deps.submissionReader.listByUser(sam.oid, { limit: 100 });
  const ws = (await deps.submissionReader.load(page.items.find((i) => i.title === spec.title)!.id))!;
  const saved = await saveAnswers(deps, sam, ws.id, { viewId: 'round1', answers: E1_FINISH_ANSWERS, expectedVersion: ws.version });
  const before = queued.length;
  await runTransition(deps, sam, ws.id, { transitionId: 'submit', expectedVersion: saved.version });
  const def = (await deps.definitions.getPublished('itRequest'))!;
  return { kinds: def.aiTasks.map((t) => t.kind), criteria: def.routing.criteria, queuedBySend: queued.slice(before) as { submissionId: string; jobId: string }[], ws };
}

describe('the routing-adds switch in the front-door seed', () => {
  it('on: version 1 has the task and the criteria, and Send queues exactly one routingAdds job', async () => {
    const r = await sendE1(true);
    expect(r.kinds).toEqual(['routingAdds']);
    expect(r.criteria).toHaveLength(12);
    const jobs = r.queuedBySend.filter((m) => m.submissionId === r.ws.id);
    expect(jobs).toHaveLength(1);
  });

  it('off: version 1 has no routingAdds task and Send queues no routingAdds job (no AI job at all)', async () => {
    const r = await sendE1(false);
    expect(r.kinds).toEqual([]);
    expect(r.queuedBySend.filter((m) => m.submissionId === r.ws.id)).toHaveLength(0);
  });

  it('frontDoorSeed with the switch on is not the default seed; with it off it is', () => {
    expect(frontDoorSeed({ routingAdds: true }).definitions['itRequest']?.aiTasks.map((t) => t.kind)).toEqual(['routingAdds']);
    expect(frontDoorSeed({ routingAdds: false }).definitions['itRequest']?.aiTasks).toEqual([]);
  });
});
