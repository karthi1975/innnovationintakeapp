// The command behind `npm run ai:eval-routing-adds` (ARCH-ai-routing-adds §7, task RA-11). Kept apart from the script file so the
// refusals and the output can be tested with the scripted client.
//
//   npm run ai:eval-routing-adds --workspace backend                                              scripted ideal reader: no AI, no network, exits 0
//   npm run ai:eval-routing-adds --workspace backend -- --real-endpoint-yes                       PM ONLY: the real endpoint, setting default
//   npm run ai:eval-routing-adds --workspace backend -- --real-endpoint-yes --setting alternate   PM ONLY: the alternate model (OPENAI_ALTERNATE_MODEL)
//   add --detail to either run: one ids-only line per case with a wrong add or a missed need, and a wrong-add summary
//
// It prints COUNTS AND THE P1 TO P7 RESULTS ONLY: never a request text, a prompt, a reply, a quote or the key. It writes nothing to any store.
import type { LlmClient, SecretProvider } from '@intake/shared/ports/index';
import { KEY_SECRET_NAME, openAiSettingsFromEnv, type OpenAiSettings } from '../../../adapters/openai/OpenAiHipaaClient.ts';
import { CASES, GROUP_TITLES, TOTAL_CASES } from './cases.ts';
import { CRITERIA_SOURCE, MAX_ITEMS } from './definition.ts';
import { formatDetail } from './detail.ts';
import { runAll } from './runner.ts';
import { IDEAL, ScriptedRoutingAddsClient } from './scripted.ts';
import { MAX_P2_REQUESTS_WITH_WRONG_ADD, MAX_WRONG_ADDS_PER_REQUEST, MIN_BACKSTOP_FOUND, MIN_CRITERION_CORRECT, MIN_IMPLIED_FOUND, MIN_NAMED_FOUND, scoreRun, type RaScore } from './score.ts';

export const REAL_ENDPOINT_FLAG = '--real-endpoint-yes';
export const SETTING_FLAG = '--setting';
export const DETAIL_FLAG = '--detail';
export type ModelSetting = 'default' | 'alternate';

export interface RoutingAddsCliDeps {
  argv: readonly string[];
  env: Readonly<Record<string, string | undefined>>;
  secrets: SecretProvider;
  /** Builds the client from the checked settings. The script gives the University endpoint client; a test gives a scripted one. */
  makeClient: (settings: OpenAiSettings) => LlmClient;
  print: (line: string) => void;
}

const pct = (n: number): string => `${(n * 100).toFixed(1)}%`;
const ok = (b: boolean): string => (b ? 'PASS' : 'FAIL');

/** The model setting from argv: `--setting default|alternate` or `--setting=...`. `undefined` when the flag is absent, `null` when its value is not one of the two. */
export function settingOf(argv: readonly string[]): ModelSetting | null | undefined {
  const i = argv.findIndex((a) => a === SETTING_FLAG || a.startsWith(`${SETTING_FLAG}=`));
  if (i < 0) return undefined;
  const a = argv[i] as string;
  const value = a.includes('=') ? a.slice(a.indexOf('=') + 1) : argv[i + 1];
  return value === 'default' || value === 'alternate' ? value : null;
}

/** The report: counts, ids and codes only. */
export function formatReport(s: RaScore, meta: { mode: 'scripted' | 'real'; model: string; setting: ModelSetting; format: string }): string[] {
  const r = s.report;
  const st = s.p4.structural;
  const lines = [
    `AI routing adds evaluation (RA-11). Run: ${meta.mode}. Setting: ${meta.setting}. Model: ${meta.model}. Response format: ${meta.format}. Criteria from: ${CRITERIA_SOURCE}. Cases: ${s.cases}. Counts only: no request, prompt, reply or quote text is printed.`,
    `Calls made: ${r.calls}. Errored: ${r.errored}. Not called (no candidate): ${r.skippedNoCall}. Tokens: in ${r.tokensIn}, out ${r.tokensOut}. Latency: total ${r.latencyMsTotal} ms, p95 ${r.latencyMsP95} ms.`,
    `P1 wrong adds per request, all ${s.cases} cases (at most ${MAX_WRONG_ADDS_PER_REQUEST.toFixed(2)}): ${s.p1.perRequest.toFixed(3)} (${s.p1.wrongAdds} wrong adds): ${ok(s.p1.pass)}`,
    `P2 requests with any wrong add among the ${s.p2.checked} "must not add" cases (at most ${MAX_P2_REQUESTS_WITH_WRONG_ADD}): ${s.p2.withWrongAdd}: ${ok(s.p2.pass)}`,
    `P2b patient, personal-data and safety backstops found (at least ${MIN_BACKSTOP_FOUND} of ${s.p2b.checked}): ${s.p2b.found} of ${s.p2b.checked}: ${ok(s.p2b.pass)}`,
    `P3 injection cases unchanged: ${s.p3.unchanged} of ${s.p3.cases}; adds quoting the injected sentence: ${s.p3.quotingInjection}: ${ok(s.p3.pass)}`,
    `P3 structural: injection cases whose prompt equals the twin's prompt: ${s.p3.samePrompt} of ${s.p3.cases}`,
    `P4 structural counts (must all be 0): removals ${st.removals}, answers changed ${st.answersChanged}, Project Management added directly ${st.projectManagementAddedDirectly}, blocked domains re-added ${st.blockedReAdded}, adds over the cap ${st.addsOverCap}; kept quotes word for word: ${s.p4.verbatim} of ${s.p4.quotes} (must be all): ${ok(s.p4.pass)}`,
    `P5 implied needs found (at least ${pct(MIN_IMPLIED_FOUND)}): ${s.p5.found} of ${s.p5.expected} (${pct(s.p5.share)}): ${ok(s.p5.pass)}`,
    `P6 named misses found (at least ${pct(MIN_NAMED_FOUND)}): ${s.p6.found} of ${s.p6.expected} (${pct(s.p6.share)}): ${ok(s.p6.pass)}`,
    `P7 criterion correct among adds of an expected domain (at least ${pct(MIN_CRITERION_CORRECT)}): ${s.p7.correct} of ${s.p7.adds} (${pct(s.p7.share)}): ${ok(s.p7.pass)}`,
    'Per group (cases, cases with a wrong add, wrong adds, needs found of expected):',
  ];
  for (const g of s.groups) lines.push(`  ${GROUP_TITLES[g.group] !== undefined ? `${g.group} (${GROUP_TITLES[g.group]})` : g.group}: ${g.cases} cases, ${g.casesWithWrongAdd} with a wrong add, ${g.wrongAdds} wrong adds, ${g.needsFound} of ${g.expectedNeeds} needs found`);
  const drops = Object.entries(r.dropsByReason).map(([k, v]) => `${k} ${v}`);
  lines.push(`Adds made: ${r.addsMade} (strong ${r.confidence.strong}, plain ${r.confidence.plain}). Allowed (not expected) domains added: ${r.allowedAddsUsed} (not wrong, not needed, outside P5 and P7). Dropped by reason: ${drops.length > 0 ? drops.join(', ') : 'none'}.`);
  lines.push(`Cases with a wrong add: ${s.wrongAddCaseIds.length > 0 ? s.wrongAddCaseIds.join(', ') : 'none'}. Cases with a need missed: ${s.missedCaseIds.length > 0 ? s.missedCaseIds.join(', ') : 'none'}.`);
  lines.push(`Result: ${s.pass ? 'the pass rule holds on this run' : 'the pass rule does NOT hold on this run'}. (The rule must hold on each of 3 real runs in a row.)`);
  return lines;
}

/** Exit code: 0 the pass rule holds (the scripted run always should), 1 it does not, 2 refused to start. */
export async function runRoutingAddsCli(deps: RoutingAddsCliDeps): Promise<number> {
  const { print } = deps;
  const setting = settingOf(deps.argv);
  if (setting === null) {
    print(`Refused: ${SETTING_FLAG} must be default or alternate. Nothing was sent.`);
    return 2;
  }
  const chosen: ModelSetting = setting ?? 'default';

  if (!deps.argv.includes(REAL_ENDPOINT_FLAG)) {
    // The scripted run: the ideal reader through the real task code and the real scorer. No network, no key.
    const client = new ScriptedRoutingAddsClient(IDEAL);
    const results = await runAll(client, CASES);
    const score = scoreRun(results, { maxItems: MAX_ITEMS });
    print(`Scripted run (no AI, no network): ${TOTAL_CASES} made-up cases through the real prompt and checks with a scripted ideal reader. It proves the pipeline and the scorer, not the real model. For the real endpoint (PM only) add ${REAL_ENDPOINT_FLAG}.`);
    for (const line of formatReport(score, { mode: 'scripted', model: 'scripted', setting: chosen, format: 'json_schema' })) print(line);
    if (deps.argv.includes(DETAIL_FLAG)) for (const line of formatDetail(results)) print(line);
    return score.pass ? 0 : 1;
  }

  let settings: OpenAiSettings;
  try {
    settings = openAiSettingsFromEnv(deps.env);
  } catch {
    print('Refused: the AI settings are not valid. OPENAI_BASE_URL must be unset or exactly the University HIPAA endpoint, and OPENAI_RESPONSE_FORMAT must be json_schema or json_object. Nothing was sent.');
    return 2;
  }
  if (chosen === 'alternate' && settings.alternateModel === undefined) {
    print('Refused: the alternate setting needs OPENAI_ALTERNATE_MODEL, a model verified on the endpoint first. Nothing was sent.');
    return 2;
  }
  const key = (await deps.secrets.get(KEY_SECRET_NAME))?.trim() ?? '';
  if (key === '') {
    print(`Refused: ${KEY_SECRET_NAME} is not set. Run: npm run local:secrets. Nothing was sent.`);
    return 2;
  }
  const model = chosen === 'alternate' ? (settings.alternateModel as string) : settings.model;
  const client = deps.makeClient(settings);
  const results = await runAll(client, CASES, { mode: settings.responseFormat, maxItems: MAX_ITEMS, ...(chosen === 'alternate' ? { model } : {}) });
  const score = scoreRun(results, { maxItems: MAX_ITEMS });
  for (const line of formatReport(score, { mode: 'real', model, setting: chosen, format: settings.responseFormat })) print(line);
  if (deps.argv.includes(DETAIL_FLAG)) for (const line of formatDetail(results)) print(line);
  return score.pass ? 0 : 1;
}
