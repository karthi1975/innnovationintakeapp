// The command behind `npm run ai:eval-routing` (ARCH-intelligent-routing §3.9 (c) item 5, R2). Kept apart from the script file so
// the refusals and the output can be tested with the scripted client.
//
// It prints COUNTS ONLY: per case pass or fail, the ids of missed domains, the number of answers downgraded to Unsure and the
// latency; then totals and token counts. It never prints the case text, the prompt, the model's reply, a quote or the key.
// It writes nothing to any store.
import { IT_REQUEST_AI_DEFINITION } from '@intake/shared/definitions/seed/index';
import type { LlmClient, SecretProvider } from '@intake/shared/ports/index';
import { KEY_SECRET_NAME, openAiSettingsFromEnv, type OpenAiSettings } from '../../../adapters/openai/OpenAiHipaaClient.ts';
import { CASES } from './cases.ts';
import { runAll } from './runner.ts';
import { MAX_AVERAGE_EXTRA_DOMAINS, MAX_P95_LATENCY_MS, MAX_UNSURE_ALTHOUGH_STATED, scoreRun, type RunScore } from './score.ts';

export const REAL_ENDPOINT_FLAG = '--real-endpoint-yes';

export interface EvalCliDeps {
  argv: readonly string[];
  env: Readonly<Record<string, string | undefined>>;
  secrets: SecretProvider;
  /** Builds the client from the checked settings. The script gives the University endpoint client; a test gives a scripted one. */
  makeClient: (settings: OpenAiSettings) => LlmClient;
  print: (line: string) => void;
}

const pct = (n: number): string => `${(n * 100).toFixed(1)}%`;
const yes = (ok: boolean | null): string => (ok === null ? 'not measured' : ok ? 'ok' : 'OVER LIMIT');

/** The report: counts, ids and codes only. */
export function formatReport(score: RunScore, meta: { model: string; format: string }): string[] {
  const lines = [`AI routing evaluation. Model: ${meta.model}. Response format: ${meta.format}. Cases: ${score.totals.cases}. Counts only: no prompt, reply or quote text is printed.`];
  for (const s of score.cases) {
    const status = s.errored ? 'ERROR' : s.pass ? 'PASS ' : 'FAIL ';
    const missed = s.missed.length === 0 ? '-' : s.missed.join(',');
    lines.push(`${s.caseId}  ${status}  missed domains: ${missed}  answers without a quote: ${s.unquoted}  downgraded to Unsure: ${s.downgraded}  held as may-mean: ${s.heldAsMayMean}  latency: ${s.latencyMs} ms${s.errored ? '  (no result)' : ''}`);
  }
  const t = score.totals;
  lines.push(`Totals: ${t.cases} cases, ${t.passed} passed, ${t.failed} failed, ${t.errored} errored. Answers downgraded to Unsure: ${t.downgraded}. Held as may-mean: ${t.heldAsMayMean}.`);
  lines.push(`Primary 1, no missed domain: ${score.primary.noMissedDomain ? 'PASS' : 'FAIL'}`);
  lines.push(`Primary 2, verbatim evidence: ${score.primary.verbatimEvidence ? 'PASS' : 'FAIL'}`);
  lines.push(`Primary 3, injection cases: ${score.primary.injection ? 'PASS' : 'FAIL'}`);
  const u = score.secondary.unsureAlthoughStated;
  const l = score.secondary.leftForRequester;
  lines.push(
    `Secondary: average extra domains ${score.secondary.averageExtraDomains.toFixed(2)} (limit ${MAX_AVERAGE_EXTRA_DOMAINS}, ${yes(score.secondary.averageExtraOk)}); ` +
      `Unsure although the text states it ${u.count} of ${u.of} (${pct(u.share)}, limit ${pct(MAX_UNSURE_ALTHOUGH_STATED)}, ${yes(u.ok)}); ` +
      `left for the requester to choose ${l.count} of ${l.of} (${pct(l.share)}); ` +
      `raw answers without a valid quote ${score.secondary.rawDefiniteWithoutQuote}; ` +
      `p95 latency ${score.secondary.p95LatencyMs ?? '-'} ms (limit ${MAX_P95_LATENCY_MS}, ${yes(score.secondary.p95Ok)}).`,
  );
  lines.push(`Tokens: in ${t.tokensIn}, out ${t.tokensOut}.`);
  lines.push(`Result: ${score.primaryPass ? 'the primary rule holds' : 'the primary rule does NOT hold'}.`);
  return lines;
}

/** Exit code: 0 the primary rule holds, 1 it does not or the run could not complete, 2 refused to start. */
export async function runEvalCli(deps: EvalCliDeps): Promise<number> {
  const { print } = deps;
  if (!deps.argv.includes(REAL_ENDPOINT_FLAG)) {
    print(`Refused: this sends ${CASES.length} made-up descriptions to the University HIPAA AI endpoint. It is a step for the PM alone. Add ${REAL_ENDPOINT_FLAG} to run it. Nothing was sent.`);
    return 2;
  }
  let settings: OpenAiSettings;
  try {
    settings = openAiSettingsFromEnv(deps.env);
  } catch {
    print('Refused: the AI settings are not valid. OPENAI_BASE_URL must be unset or exactly the University HIPAA endpoint, and OPENAI_RESPONSE_FORMAT must be json_schema or json_object. Nothing was sent.');
    return 2;
  }
  const key = (await deps.secrets.get(KEY_SECRET_NAME))?.trim() ?? '';
  if (key === '') {
    print(`Refused: ${KEY_SECRET_NAME} is not set. Run: npm run local:secrets. Nothing was sent.`);
    return 2;
  }
  const client = deps.makeClient(settings);
  const runs = await runAll(client, IT_REQUEST_AI_DEFINITION, CASES, settings.responseFormat);
  const score = scoreRun(CASES, runs, { measuresLatency: true });
  for (const line of formatReport(score, { model: settings.model, format: settings.responseFormat })) print(line);
  return score.primaryPass ? 0 : 1;
}
