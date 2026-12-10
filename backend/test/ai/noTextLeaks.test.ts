import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SecretProvider } from '@intake/shared/ports/index';
import { OpenAiHipaaClient } from '../../src/adapters/openai/OpenAiHipaaClient.ts';
import { FailingLlmClient } from '../fakes/llm/FakeLlmClient.ts';
import { NARRATIVE, NARRATIVE_MARKER, RESPONSE_MARKER, Q, aiWorld, modelAnswer } from './aiHelpers.ts';

const KEY_MARKER = 'sk-test-KEYMARKER-9999999999999999';
const MARKERS = [NARRATIVE_MARKER, RESPONSE_MARKER, KEY_MARKER, 'KEYMARKER'];

afterEach(() => vi.restoreAllMocks());

function capture(): { text: () => string } {
  const out: string[] = [];
  for (const m of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, m).mockImplementation((...args: unknown[]) => void out.push(args.map(String).join(' ')));
  }
  vi.spyOn(process.stdout, 'write').mockImplementation((chunk: unknown) => {
    out.push(String(chunk));
    return true;
  });
  vi.spyOn(process.stderr, 'write').mockImplementation((chunk: unknown) => {
    out.push(String(chunk));
    return true;
  });
  return { text: () => out.join('\n') };
}

describe('no prompt, narrative, response or key text in logs', () => {
  it('a successful job: logger events and stdout carry none of the seeded markers', async () => {
    const seen = capture();
    const w = await aiWorld(undefined, { respond: () => modelAnswer({ [Q.title]: { value: `Title ${RESPONSE_MARKER}`, quote: 'automated text reminders' } }) });
    const r = await w.call('ai.requestJob', 'sam', { params: { id: w.id }, body: { task: 'prefill', narrative: NARRATIVE } });
    await w.rt.queue.idle();
    const body = JSON.stringify(w.rt.logger.events);
    expect(body).toContain('aiJob');
    for (const m of MARKERS) {
      expect(body, `logger has ${m}`).not.toContain(m);
      expect(seen.text(), `stdout has ${m}`).not.toContain(m);
    }
    // The job item and the poll response carry no text either.
    const job = await w.call('ai.getJob', 'sam', { params: { id: w.id, jobId: r.body.jobId } });
    for (const m of MARKERS) expect(JSON.stringify(job.body)).not.toContain(m);
  });

  it('a failing job and a failing HTTP call: logs and errors carry none of the markers', async () => {
    const seen = capture();
    const secrets: SecretProvider = { get: async () => KEY_MARKER };
    const real = new OpenAiHipaaClient({
      secrets,
      fetch: async () => new Response(JSON.stringify({ error: { message: `${RESPONSE_MARKER} ${NARRATIVE_MARKER}` } }), { status: 500 }),
      sleep: async () => undefined,
      maxRetries: 1,
    });
    const w = await aiWorld(real);
    await w.call('ai.requestJob', 'sam', { params: { id: w.id }, body: { task: 'prefill', narrative: NARRATIVE } });
    await w.rt.queue.idle();
    const w2 = await aiWorld(new FailingLlmClient('timeout'));
    await w2.call('ai.requestJob', 'sam', { params: { id: w2.id }, body: { task: 'prefill', narrative: NARRATIVE } });
    await w2.rt.queue.idle();
    const body = JSON.stringify([...w.rt.logger.events, ...w2.rt.logger.events]);
    for (const m of MARKERS) {
      expect(body).not.toContain(m);
      expect(seen.text()).not.toContain(m);
    }
    expect(w.rt.logger.events.some((e) => e.event.kind === 'aiJob' && e.event.outcome === 'failed' && e.event.errorCode === 'unavailable')).toBe(true);
  });
});
