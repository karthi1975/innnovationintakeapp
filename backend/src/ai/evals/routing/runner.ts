// Runs one evaluation case through the real prefill path (ARCH-intelligent-routing §3.8): the same request builder and the same
// validation the job uses, then the routing rules on the suggestions as they would be stored. The client is injected: the
// scripted fake in tests, the University endpoint client in the PM-only script. Nothing here writes to a store or logs text.
import type { Definition } from '@intake/shared/definitions/types';
import { effectiveAnswers } from '@intake/shared/engine/answers/index';
import { computeRouting } from '@intake/shared/engine/routing/index';
import { LlmError } from '@intake/shared/ports/errors';
import type { LlmClient, LlmRequest } from '@intake/shared/ports/index';
import { fromModelValue } from '../../jsonSchema.ts';
import { quoteIsIn } from '../../quotes.ts';
import { buildPrefillRequest, dropUnsupportedFollowUps, interpretPrefill, prefillTargets } from '../../tasks/prefill.ts';
import { isUnsureValue, QUESTION_ID, type EvalCase } from './cases.ts';
import type { CaseRun, StoredSuggestion } from './score.ts';

const ROUTING_QUESTION_IDS: ReadonlySet<string> = new Set(Object.values(QUESTION_ID));
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The prefill task of the definition, the way the job reads it. */
export function prefillConfigOf(def: Definition) {
  const config = def.aiTasks.find((c) => c.kind === 'prefill');
  if (!config) throw new Error('The definition has no prefill task.');
  return config;
}

export async function runCase(client: LlmClient, def: Definition, c: EvalCase, mode: LlmRequest['mode'] = 'json_schema'): Promise<CaseRun> {
  const config = prefillConfigOf(def);
  const built = buildPrefillRequest({
    targets: prefillTargets(def, config),
    narrative: c.text,
    mode,
    ...(config.intro !== undefined ? { intro: config.intro } : {}),
    ...(config.deadline !== undefined ? { deadline: config.deadline } : {}),
  });
  const empty: CaseRun = { caseId: c.id, stored: [], routed: [], rawDefiniteWithoutQuote: 0, downgraded: 0, heldAsMayMean: 0, tokensIn: 0, tokensOut: 0, latencyMs: 0 };
  try {
    const response = await client.generate(built.request);
    const interpreted = interpretPrefill(response.json, built.keys, c.text);
    const supported = dropUnsupportedFollowUps({ kept: interpreted.kept, def, saved: {} });
    const stored: StoredSuggestion[] = supported.kept.map((p) => ({ questionId: p.questionId, value: p.value, quote: p.quote, ...(p.notStated === true ? { notStated: true as const } : {}), ...(p.mayMean !== undefined ? { mayMean: p.mayMean } : {}) }));

    // Raw output: answers that are not Unsure and have no quote that is in the text, counted before the server's checks.
    let rawDefiniteWithoutQuote = 0;
    if (isObj(response.json)) {
      for (const { key, question } of built.keys) {
        if (!ROUTING_QUESTION_IDS.has(question.id)) continue;
        const entry = (response.json as Record<string, unknown>)[key];
        if (!isObj(entry)) continue;
        const value = fromModelValue(question, entry['value']);
        if (!value.ok || isUnsureValue(value.value)) continue;
        if (typeof entry['quote'] !== 'string' || !quoteIsIn(entry['quote'], c.text)) rawDefiniteWithoutQuote += 1;
      }
    }
    // Every reason an answer was stored as Unsure instead of what the model said (a dropped answer on a routing question), and the answers held as "may mean".
    const downgraded = interpreted.drops.filter((d) => d.questionId !== undefined && ROUTING_QUESTION_IDS.has(d.questionId)).length;
    const heldAsMayMean = stored.filter((s) => ROUTING_QUESTION_IDS.has(s.questionId) && s.mayMean !== undefined).length;

    const answers = Object.fromEntries(stored.filter((s) => ROUTING_QUESTION_IDS.has(s.questionId)).map((s) => [s.questionId, s.value]));
    const routing = computeRouting(
      { domains: def.domains, questions: def.questions, routing: def.routing, workflow: def.workflow },
      { answers: effectiveAnswers(def, answers) },
    );
    return {
      caseId: c.id,
      stored,
      routed: routing.routedDomains,
      rawDefiniteWithoutQuote,
      downgraded,
      heldAsMayMean,
      tokensIn: response.usage.inputTokens,
      tokensOut: response.usage.outputTokens,
      latencyMs: response.latencyMs,
    };
  } catch (error) {
    // The code only: never a message, which could carry text.
    return { ...empty, error: error instanceof LlmError ? error.errorCode : 'error' };
  }
}

export async function runAll(client: LlmClient, def: Definition, cases: readonly EvalCase[], mode: LlmRequest['mode'] = 'json_schema'): Promise<CaseRun[]> {
  const runs: CaseRun[] = [];
  for (const c of cases) runs.push(await runCase(client, def, c, mode));
  return runs;
}
