import { afterEach, describe, expect, it, vi } from 'vitest';
import { FailingLlmClient } from '../fakes/llm/FakeLlmClient.ts';
import { MODEL_MARKER, PERSON_MARKER, Q, REQUIREMENT, SECRET_MARKER, SRC_MARKER, answerFor, doorDraftWorld } from './doorDraftWorld.ts';

afterEach(() => vi.restoreAllMocks());

function capture(): { text: () => string } {
  const out: string[] = [];
  for (const m of ['log', 'info', 'warn', 'error', 'debug'] as const) vi.spyOn(console, m).mockImplementation((...args: unknown[]) => void out.push(args.map(String).join(' ')));
  vi.spyOn(process.stdout, 'write').mockImplementation((chunk: unknown) => (out.push(String(chunk)), true));
  vi.spyOn(process.stderr, 'write').mockImplementation((chunk: unknown) => (out.push(String(chunk)), true));
  return { text: () => out.join('\n') };
}

describe('doorDraft: no source, prompt or model text in logs, history or job records', () => {
  it('a successful draft and its decisions', async () => {
    const seen = capture();
    const w = await doorDraftWorld({
      respond: (r) =>
        answerFor(r, {
          'Summarise the security impact': { value: `Impact ${MODEL_MARKER}`, quote: 'reminds patients by text message' },
          'Does it need a fast review?': { value: 'wrong shape', quote: `not in the text ${MODEL_MARKER}` },
        }),
    });
    const asked = await w.run();
    const [s] = await w.suggestions();
    await w.decide('dana', s!.id, { decision: 'accept' });
    const history = (await w.rt.deps.submissionReader.history(w.id, { staff: true }, { limit: 200 })).items;
    const job = await w.call('ai.getJob', 'dana', { params: { id: w.id, jobId: asked.body.jobId } });
    const body = JSON.stringify([w.rt.logger.events, job.body]);
    expect(body).toContain('doorDraft');
    expect(history.some((e) => e.action === 'ai.generated')).toBe(true);
    // The saved answer is the one thing that may hold model text: it is in the door answers, never in a log or a history event.
    const everything = JSON.stringify([body, history]);
    for (const m of [SRC_MARKER, SECRET_MARKER, PERSON_MARKER, MODEL_MARKER, 'not in the text', 'reminds patients']) {
      expect(everything, `output has ${m}`).not.toContain(m);
      expect(seen.text(), `stdout has ${m}`).not.toContain(m);
    }
    // The stored job no longer holds the source.
    expect(JSON.stringify(await w.rt.deps.aiJobs.getJob(w.id, asked.body.jobId))).not.toContain(SRC_MARKER);
    expect(REQUIREMENT).toBeTruthy();
    expect(Q.summary).toBeTruthy();
  });

  it('a failing draft', async () => {
    const seen = capture();
    const w = await doorDraftWorld({ llm: new FailingLlmClient('timeout') });
    await w.run();
    const body = JSON.stringify(w.rt.logger.events);
    expect(w.rt.logger.events.some((e) => e.event.kind === 'aiJob' && e.event.task === 'doorDraft' && e.event.outcome === 'failed' && e.event.errorCode === 'timeout')).toBe(true);
    for (const m of [SRC_MARKER, SECRET_MARKER, PERSON_MARKER]) {
      expect(body).not.toContain(m);
      expect(seen.text()).not.toContain(m);
    }
  });
});
