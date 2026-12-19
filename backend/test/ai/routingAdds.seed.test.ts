// A freshly loaded sample store, AI routing on, a scripted model (no network, no real AI): no request ends with a failed AI check,
// and a model that really fails still records "failed". The seed dates its records on a clock of its own, so the queued jobs run
// long after the lock they were queued under has expired by that clock.
import { describe, expect, it } from 'vitest';
import { LlmError } from '@intake/shared/ports/errors';
import type { LlmClient, LlmRequest, LlmResponse } from '@intake/shared/ports/index';
import { PAST_REQUESTER, PERSONAS } from '../../src/local/personas.ts';
import { runSeed } from '../../src/local/seed/index.ts';
import { aiRoutingCheckOf } from '../../src/usecases/workspace/view.ts';
import { runAiJob } from '../../src/usecases/ai/index.ts';
import { buildTestDeps } from '../helpers/deps.ts';

class FakeLlm implements LlmClient {
  calls = 0;
  constructor(private readonly failWith?: LlmError) {}
  /** Names the first listed criterion and quotes a sentence of the request: the reply that reaches the add gate. */
  private addsFor(request: LlmRequest): unknown[] {
    const text = request.messages[1]!.content;
    const criterionId = /Criteria \(id \| domain \| text\):\n(\S+) \|/.exec(text)?.[1];
    const body = text.split('The request:\n')[1] ?? '';
    const quote = body.split('\n').map((l) => l.replace(/^[^:]*:\s*/, '').trim()).find((l) => l.length > 30 && !l.startsWith('<') && !l.includes('Respond with'));
    return criterionId && quote ? [{ criterionId, evidence: [quote], inference: 'The request needs this IT domain.' }] : [];
  }
  async generate(_request: LlmRequest): Promise<LlmResponse> {
    this.calls += 1;
    if (this.failWith) throw this.failWith;
    return { json: { adds: this.addsFor(_request) }, model: 'fake-model', usage: { inputTokens: 1, outputTokens: 1 }, latencyMs: 1 };
  }
}

async function seeded(llm: LlmClient) {
  const rt = await buildTestDeps({ bootstrap: false, llm });
  // As in the local run: the worker reads today's date, the seed dates its records weeks earlier.
  const nowIso = '2026-12-18T10:00:00.000Z';
  const deps = { ...rt.deps, clock: { now: () => nowIso } };
  rt.queue.attach((m) => runAiJob(deps, m));
  await runSeed(deps, undefined, { profile: 'frontDoor', itrRoutingAi: true, clockStart: '2026-01-05T09:00:00.000Z' });
  await rt.queue.idle();
  const oids = [...PERSONAS.map((p) => p.auth.oid), PAST_REQUESTER.auth.oid];
  const ids = new Set<string>();
  for (const oid of oids) for (const i of (await rt.deps.submissionReader.listByUser(oid, { limit: 200 })).items) ids.add(i.id);
  const states: string[] = [];
  for (const id of ids) {
    const history = (await rt.deps.submissionReader.history(id, { staff: true })).items;
    const check = aiRoutingCheckOf(history, (d) => d);
    if (check) states.push(check.state);
  }
  return { ids, states };
}

describe('sample data with AI routing on', () => {
  it('leaves no request with a failed AI check, and the check does happen', async () => {
    const llm = new FakeLlm();
    const { ids, states } = await seeded(llm);
    expect(ids.size).toBeGreaterThan(5);
    expect(states.filter((s) => s === 'failed' || s === 'conflict')).toEqual([]);
    expect(llm.calls).toBeGreaterThan(0);
    expect(states).toContain('added');
  });

  it('a model that really fails still records failed', async () => {
    const { states } = await seeded(new FakeLlm(new LlmError('unavailable')));
    expect(states).toContain('failed');
  });
});
