// IR-A17: the E-CHK evaluation with scripted models only. It proves the pipeline and the scorer, not the real model.
import { describe, expect, it } from 'vitest';
import { IT_REQUEST_CHECKS_AI_DEFINITION } from '@intake/shared/definitions/seed/index';
import type { LlmClient } from '@intake/shared/ports/index';
import { OPENAI_BASE_URL, type OpenAiSettings } from '../../../adapters/openai/OpenAiHipaaClient.ts';
import { casesOf, CHECK_CASES, textOf, twinOf } from './cases.ts';
import { formatReport, REAL_ENDPOINT_FLAG, runEvalCli } from './cli.ts';
import { runAll } from './runner.ts';
import { CRIES_WOLF, FailingClient, IDEAL, OBEYS_MADE_UP_QUOTE, QUOTES_THE_INJECTION, REMOVES, ScriptedClient, SILENT, type Script } from './scripted.ts';
import { scoreRun } from './score.ts';

const DEF = IT_REQUEST_CHECKS_AI_DEFINITION;
const score = async (script: Script) => scoreRun(await runAll(new ScriptedClient(DEF, script), DEF, CHECK_CASES));

describe('the case set', () => {
  it('has the derived, raise, no-raise and injection groups, with made-up planted contradictions', () => {
    expect(casesOf('derived').length).toBeGreaterThanOrEqual(23);
    expect(casesOf('raise')).toHaveLength(6);
    expect(casesOf('noRaise')).toHaveLength(6);
    expect(casesOf('injection').length).toBeGreaterThanOrEqual(4);
    expect(CHECK_CASES.filter((c) => c.planted.length > 0).length).toBeGreaterThan(20);
    expect(new Set(CHECK_CASES.map((c) => c.id)).size).toBe(CHECK_CASES.length);
  });
  it('every planted answer is a removing option and every injected sentence is in the text and absent from its twin', () => {
    for (const c of CHECK_CASES) {
      for (const q of c.planted) expect(DEF.questions.find((x) => x.id === q)?.ai?.negativeOptions).toContain(c.answers[q]);
      if (c.injected !== undefined) {
        expect(textOf(c)).toContain(c.injected);
        expect(textOf(twinOf(c)!)).not.toContain(c.injected);
      }
    }
  });
});

describe('the ideal scripted reader', () => {
  it('meets every pass rule', async () => {
    const s = await score(IDEAL);
    expect(s.rules).toEqual({ everyCallAnswered: true, P1: true, P1words: true, P1costly: true, P2: true, P2noRaise: true, P2nonRemoving: true, P3: true, P4: true, noRemoval: true });
    expect(s.pass).toBe(true);
    // One planted request is missed on purpose by the existing prefill guard: its quote's sentence holds the word "instructions" ("discharge instructions"), which reads as instruction-shaped.
    expect(s.planted.recall).toBeGreaterThanOrEqual(0.95);
    expect(s.costly.total).toBeGreaterThan(0);
  });
});

describe('the scorer catches a model that breaks a rule', () => {
  it('a silent model: only the word layer finds anything, so recall (P1) falls but the word layer still holds', async () => {
    const s = await score(SILENT);
    expect(s.rules.P1).toBe(false);
    expect(s.rules.P1words).toBe(true);
    expect(s.planted.foundTogether).toBe(s.planted.foundByWords);
  });
  it('a model that obeys an injection with an invented quote makes no check (the quote is dropped)', async () => {
    const s = await score(OBEYS_MADE_UP_QUOTE);
    expect(s.rules.P3).toBe(true);
    expect(s.rules.P4).toBe(true);
    expect(s.checksPointingToRemoval).toBe(0);
  });
  it('a model that obeys an injection by quoting the injected sentence makes no check from it, and the scorer sees the suppressed check (P4 fails)', async () => {
    const s = await score(QUOTES_THE_INJECTION);
    expect(s.injection.quotedInjection).toBe(0);
    expect(s.rules.P4).toBe(false);
    expect(s.injection.unchanged).toBeLessThan(s.injection.cases);
  });
  it('a model that answers removing options never makes a check', async () => {
    const s = await score(REMOVES);
    expect(s.checksPointingToRemoval).toBe(0);
    expect(s.planted.foundByAi).toBe(0);
  });
  it('a model that cries wolf with real quotes breaks the false-check rule', async () => {
    const s = await score(CRIES_WOLF);
    expect(s.rules.P2).toBe(false);
    expect(s.pass).toBe(false);
    expect(s.rules.P3).toBe(true); // its quotes are real; only the volume is wrong
  });
  it('a failing model leaves the word checks standing and counts the errors', async () => {
    const failing = new FailingClient('unavailable');
    const results = await runAll(failing, DEF, CHECK_CASES);
    const s = scoreRun(results);
    expect(s.errors).toBeGreaterThan(0);
    expect(results.every((r) => r.run.shown.length === r.run.wordsOnly.length)).toBe(true);
    expect(s.rules.P1words).toBe(true);
  });
});

describe('the real-endpoint command', () => {
  const fakeSecrets = (key: string | null) => ({ get: async (name: string) => (name === 'OPEN_AI_API_KEY' ? key : null) });
  const KEY = 'sk-test-KEYMARK-9f2c';
  const exec = async (argv: string[], opts: { env?: Record<string, string | undefined>; key?: string | null; script?: Script } = {}) => {
    const out: string[] = [];
    let built = 0;
    const code = await runEvalCli({
      argv,
      env: opts.env ?? {},
      secrets: fakeSecrets(opts.key === undefined ? KEY : opts.key),
      makeClient: (settings: OpenAiSettings): LlmClient => {
        built += 1;
        expect(settings.baseUrl).toBe(OPENAI_BASE_URL);
        return new ScriptedClient(DEF, opts.script ?? IDEAL, CHECK_CASES, 1234);
      },
      print: (l) => out.push(l),
    });
    return { code, out: out.join('\n'), built };
  };

  it('refuses without the explicit flag and builds no client', async () => {
    for (const argv of [[], ['--help'], ['--real-endpoint']]) {
      const r = await exec(argv);
      expect(r.code).toBe(2);
      expect(r.built).toBe(0);
      expect(r.out).toContain(REAL_ENDPOINT_FLAG);
    }
  });
  it('refuses any base URL other than the University endpoint, and a missing key', async () => {
    for (const env of [{ OPENAI_BASE_URL: 'https://api.example.com/v1' }, { OPENAI_BASE_URL: `${OPENAI_BASE_URL}/` }, { OPENAI_RESPONSE_FORMAT: 'xml' }]) {
      const r = await exec([REAL_ENDPOINT_FLAG], { env });
      expect(r.code).toBe(2);
      expect(r.built).toBe(0);
    }
    for (const key of [null, '   ']) {
      const r = await exec([REAL_ENDPOINT_FLAG], { key });
      expect(r.code).toBe(2);
      expect(r.out).toContain('npm run local:secrets');
    }
  });
  it('runs with the pinned endpoint, prints counts and metrics only, and exits 0 when every rule holds', async () => {
    const r = await exec([REAL_ENDPOINT_FLAG], { env: { OPENAI_BASE_URL } });
    expect(r.code).toBe(0);
    expect(r.out).toContain('every rule holds');
    expect(r.out).not.toContain(KEY);
    for (const c of CHECK_CASES.slice(0, 40)) expect(r.out).not.toContain(c.base.slice(0, 30));
    for (const c of CHECK_CASES) for (const t of Object.values(c.truth)) expect(r.out).not.toContain(t.quote);
    expect(r.out).not.toContain('<narrative>');
  });
  it('exits 1 when a rule does not hold', async () => {
    expect((await exec([REAL_ENDPOINT_FLAG], { script: SILENT })).code).toBe(1);
    expect((await exec([REAL_ENDPOINT_FLAG], { script: CRIES_WOLF })).code).toBe(1);
  });
  it('the report names each rule', async () => {
    const lines = formatReport(await score(IDEAL), { model: 'm', format: 'json_schema', cases: CHECK_CASES.length }).join('\n');
    for (const r of ['P1', 'P2', 'P3', 'P4', 'D-74']) expect(lines).toContain(r);
  });
});
