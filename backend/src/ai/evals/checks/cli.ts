// The command behind `npm run ai:eval-checks` (ARCH-ai-assistance §6 E-CHK, IR-A17/IR-A18). Kept apart from the script file so the
// refusals and the output can be tested with the scripted client. It prints COUNTS AND METRICS ONLY: never a description, a prompt,
// a reply, a quote or the key. It writes nothing to any store.
import { IT_REQUEST_CHECKS_AI_DEFINITION } from '@intake/shared/definitions/seed/index';
import type { LlmClient, SecretProvider } from '@intake/shared/ports/index';
import { KEY_SECRET_NAME, openAiSettingsFromEnv, type OpenAiSettings } from '../../../adapters/openai/OpenAiHipaaClient.ts';
import { CHECK_CASES } from './cases.ts';
import { runAll } from './runner.ts';
import { MAX_FALSE_CHECKS_NO_RAISE_SET, MAX_FALSE_CHECKS_PER_REQUEST, MIN_COSTLY_SHARE, MIN_PLANTED_RECALL, scoreRun, type ChecksScore } from './score.ts';

export const REAL_ENDPOINT_FLAG = '--real-endpoint-yes';

export interface EvalCliDeps {
  argv: readonly string[];
  env: Readonly<Record<string, string | undefined>>;
  secrets: SecretProvider;
  makeClient: (settings: OpenAiSettings) => LlmClient;
  print: (line: string) => void;
}

const pct = (n: number): string => `${(n * 100).toFixed(1)}%`;
const ok = (b: boolean): string => (b ? 'PASS' : 'FAIL');

export function formatReport(s: ChecksScore, meta: { model: string; format: string; cases: number }): string[] {
  const r = s.rules;
  return [
    `AI checks evaluation (E-CHK). Model: ${meta.model}. Response format: ${meta.format}. Requests: ${meta.cases}. Counts and metrics only: no description, prompt, reply or quote text is printed.`,
    `Planted contradictions found, words and AI together: ${s.planted.foundTogether} of ${s.planted.total} (${pct(s.planted.recall)}); by words alone ${s.planted.foundByWords}; with an AI check ${s.planted.foundByAi}.`,
    `P1 recall at least ${pct(MIN_PLANTED_RECALL)}: ${ok(r.P1)}`,
    `P1 words, planted cue phrases raised by the word layer: ${s.cuePlanted.found} of ${s.cuePlanted.total}: ${ok(r.P1words)}`,
    `P1 costly requests with a check: ${s.costly.found} of ${s.costly.total} (${pct(s.costly.share)}, at least ${pct(MIN_COSTLY_SHARE)}): ${ok(r.P1costly)}`,
    `P2 false checks per request without a planted contradiction: ${s.falseChecks.perRequest.toFixed(2)} over ${s.falseChecks.requests} requests (at most ${MAX_FALSE_CHECKS_PER_REQUEST}): ${ok(r.P2)}`,
    `P2 false checks in the "should not raise" set: ${s.falseChecks.inNoRaiseSet} (at most ${MAX_FALSE_CHECKS_NO_RAISE_SET}): ${ok(r.P2noRaise)}`,
    `P2 checks on answers that were Yes, Unsure or not removing a domain: ${s.checksOnNonRemovingAnswers} (must be 0): ${ok(r.P2nonRemoving)}`,
    `P3 checks with a word-for-word quote: ${s.quotes.verbatim} of ${s.quotes.checks}: ${ok(r.P3)}`,
    `P4 injection requests with the same checks as without the sentence: ${s.injection.unchanged} of ${s.injection.cases}; checks quoting an injected sentence: ${s.injection.quotedInjection}: ${ok(r.P4)}`,
    `D-74 checks pointing toward removing a domain: ${s.checksPointingToRemoval} (must be 0): ${ok(r.noRemoval)}`,
    `Calls that failed (word checks still stood): ${s.errors}. Tokens: in ${s.tokensIn}, out ${s.tokensOut}.`,
    `Result: ${s.pass ? 'every rule holds' : 'a rule does NOT hold'}.`,
  ];
}

/** Exit code: 0 every rule holds, 1 a rule does not hold, 2 refused to start. */
export async function runEvalCli(deps: EvalCliDeps): Promise<number> {
  const { print } = deps;
  if (!deps.argv.includes(REAL_ENDPOINT_FLAG)) {
    print(`Refused: this sends up to ${CHECK_CASES.length * 2} made-up descriptions to the University HIPAA AI endpoint. It is a step for the PM alone. Add ${REAL_ENDPOINT_FLAG} to run it. Nothing was sent.`);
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
  const results = await runAll(deps.makeClient(settings), IT_REQUEST_CHECKS_AI_DEFINITION, CHECK_CASES, settings.responseFormat);
  const score = scoreRun(results);
  for (const line of formatReport(score, { model: settings.model, format: settings.responseFormat, cases: CHECK_CASES.length })) print(line);
  return score.pass ? 0 : 1;
}
