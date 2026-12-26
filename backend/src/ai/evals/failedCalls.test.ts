// A model that is mostly not reachable must not pass an evaluation: where the right answer is "nothing", a failed call looks like a right
// answer. Scripted readers only: no AI, no network, no key.
import { describe, expect, it } from 'vitest';
import { IT_REQUEST_CHECKS_AI_DEFINITION as DEF } from '@intake/shared/definitions/seed/index';
import { LlmError } from '@intake/shared/ports/errors';
import type { LlmClient } from '@intake/shared/ports/index';
import { CHECK_CASES } from './checks/cases.ts';
import { formatReport as checksReport } from './checks/cli.ts';
import { runAll as runChecks } from './checks/runner.ts';
import { IDEAL as IDEAL_CHECKS, ScriptedClient } from './checks/scripted.ts';
import { scoreRun as scoreChecks } from './checks/score.ts';
import { CASES } from './routingAdds/cases.ts';
import { formatReport as addsReport } from './routingAdds/cli.ts';
import { MAX_ITEMS } from './routingAdds/definition.ts';
import { runAll as runAdds } from './routingAdds/runner.ts';
import { IDEAL as IDEAL_ADDS, ScriptedRoutingAddsClient } from './routingAdds/scripted.ts';
import { scoreRun as scoreAdds } from './routingAdds/score.ts';

/** Answers like `inner`, but a reply without any finding never arrives. */
const failsWhenEmpty = (inner: LlmClient, isEmpty: (json: unknown) => boolean): LlmClient => ({
  generate: async (request) => {
    const reply = await inner.generate(request);
    if (isEmpty(reply.json)) throw new LlmError('timeout');
    return reply;
  },
});

describe('failed calls', () => {
  it('routing adds: every rule about the answers holds, and the run still does not pass', async () => {
    const client = failsWhenEmpty(new ScriptedRoutingAddsClient(IDEAL_ADDS), (json) => Object.values(json as object).every((v) => !Array.isArray(v) || v.length === 0));
    const s = scoreAdds(await runAdds(client, CASES), { maxItems: MAX_ITEMS });
    expect(s.report.errored).toBeGreaterThan(20);
    expect([s.p1, s.p2, s.p2b, s.p3, s.p4, s.p5, s.p6, s.p7].every((p) => p.pass)).toBe(true);
    expect(s.pass).toBe(false);
    const text = addsReport(s, { mode: 'scripted', model: 'm', setting: 'default', format: 'json_schema' }).join('\n');
    expect(text).toContain(`Calls that failed (must be 0): ${s.report.errored}: FAIL`);
  });

  it('checks: every rule about the answers holds, and the run still does not pass', async () => {
    const client = failsWhenEmpty(new ScriptedClient(DEF, IDEAL_CHECKS), (json) => Object.values(json as object).every((v) => v === null));
    const s = scoreChecks(await runChecks(client, DEF, CHECK_CASES));
    expect(s.errors).toBeGreaterThan(0);
    const { everyCallAnswered, ...others } = s.rules;
    expect(Object.values(others).every(Boolean)).toBe(true);
    expect(everyCallAnswered).toBe(false);
    expect(s.pass).toBe(false);
    expect(checksReport(s, { model: 'm', format: 'json_schema', cases: CHECK_CASES.length }).join('\n')).toContain(
      `Calls that failed (must be 0; word checks still stood): ${s.errors}: FAIL`,
    );
  });
});
