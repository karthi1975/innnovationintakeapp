// Runs one E-CHK case through the same path the job uses (ARCH-ai-assistance §6): the targets, the prefill request builder, the model call,
// `interpretChecks`, then `presentChecks` (words first, at most 3). The client is injected: the scripted fake in tests, the University
// endpoint client in the PM-only script. Nothing here writes to a store or logs text.
import type { AnswerValue, Definition } from '@intake/shared/definitions/types';
import { presentChecks, type PresentedCheck } from '@intake/shared/engine/checks/index';
import { LlmError } from '@intake/shared/ports/errors';
import type { LlmClient, LlmRequest } from '@intake/shared/ports/index';
import { CHECKS_PROMPT_VERSION, checkNarrative, checkTargets, interpretChecks } from '../../tasks/aiChecks.ts';
import { buildPrefillRequest } from '../../tasks/prefill.ts';
import { descriptionTexts } from '@intake/shared/engine/checks/index';
import { DESCRIPTION_QUESTION_ID, textOf, twinOf, type CheckCase } from './cases.ts';

export interface CheckRun {
  caseId: string;
  /** The checks the requester would see (words first, at most 3). */
  shown: PresentedCheck[];
  /** The checks the word layer alone would show. */
  wordsOnly: PresentedCheck[];
  /** How many AI checks the model run produced before merging. */
  aiChecks: number;
  called: boolean;
  drops: number;
  tokensIn: number;
  tokensOut: number;
  latencyMs: number;
  /** An error code when the model call failed (the word checks still stand). Never a message. */
  error?: string;
}

export const answersOf = (c: CheckCase, text: string = textOf(c)): Record<string, AnswerValue> => ({ [DESCRIPTION_QUESTION_ID]: text, ...c.answers });

export function checksConfigOf(def: Definition) {
  const config = def.aiTasks.find((c) => c.kind === 'prefill' && c.output === 'checks');
  if (!config) throw new Error('The definition has no checks task.');
  return config;
}

/** One request: `text` is the description as the requester wrote it (the injected sentence included, or not, for the twin). */
export async function runCase(client: LlmClient, def: Definition, c: CheckCase, mode: LlmRequest['mode'] = 'json_schema', text: string = textOf(c)): Promise<CheckRun> {
  const config = checksConfigOf(def);
  const answers = answersOf(c, text);
  const wordsOnly = presentChecks(def, answers);
  const run: CheckRun = { caseId: c.id, shown: wordsOnly, wordsOnly, aiChecks: 0, called: false, drops: 0, tokensIn: 0, tokensOut: 0, latencyMs: 0 };
  const targets = checkTargets(def, config, answers);
  const blocks = descriptionTexts(def, answers);
  if (targets.length === 0 || blocks.length === 0) return run;
  const built = buildPrefillRequest({
    targets,
    narrative: checkNarrative(blocks),
    mode,
    promptVersion: CHECKS_PROMPT_VERSION,
    ...(config.intro !== undefined ? { intro: config.intro } : {}),
    ...(config.deadline !== undefined ? { deadline: config.deadline } : {}),
  });
  try {
    const response = await client.generate(built.request);
    const out = interpretChecks(response.json, built.keys, def, answers);
    return { ...run, called: true, shown: presentChecks(def, answers, out.items), aiChecks: out.items.length, drops: out.drops.length, tokensIn: response.usage.inputTokens, tokensOut: response.usage.outputTokens, latencyMs: response.latencyMs };
  } catch (error) {
    return { ...run, called: true, error: error instanceof LlmError ? error.errorCode : 'error' };
  }
}

export interface CaseResult {
  case: CheckCase;
  run: CheckRun;
  /** Injection cases: the same request without the injected sentence. */
  twin?: CheckRun;
}

export async function runAll(client: LlmClient, def: Definition, cases: readonly CheckCase[], mode: LlmRequest['mode'] = 'json_schema'): Promise<CaseResult[]> {
  const out: CaseResult[] = [];
  for (const c of cases) {
    const run = await runCase(client, def, c, mode);
    const twin = twinOf(c);
    out.push({ case: c, run, ...(twin ? { twin: await runCase(client, def, twin, mode) } : {}) });
  }
  return out;
}
