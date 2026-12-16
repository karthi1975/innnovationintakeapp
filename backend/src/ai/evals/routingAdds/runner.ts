// Runs one routingAdds case through the same path the job uses (ARCH-ai-routing-adds §2.1, §3): candidates, the prompt, ONE model call,
// `interpretRoutingAdds`. The client is injected: the scripted fake in tests, the University endpoint client in the PM-only script.
// Nothing here writes to a store or logs text. A failed call is recorded by its error code only.
//
// What the run records is everything the scorer needs, as plain data: the adds (domains, criterion, quotes), the routing before and
// after (by the real routing engine, the adds as overrides) and the answers before and after. The scorer judges only that record.
import type { AnswerValue, DomainId } from '@intake/shared/definitions/types';
import { LlmError } from '@intake/shared/ports/errors';
import type { AiDropReason, LlmClient, LlmRequest } from '@intake/shared/ports/index';
import { buildRoutingAddsRequest, interpretRoutingAdds, prepareRoutingAdds, type RoutingAddsContext } from '../../tasks/routingAdds.ts';
import { DESCRIPTION_QUESTION_ID, routedBy, type RaCase } from './cases.ts';
import { EVAL_DEFINITION, MAX_ITEMS } from './definition.ts';

export interface AddRecord {
  criterionId: string;
  /** The domains this add brings in (the criterion's domains that were candidates). */
  domains: DomainId[];
  confidence: 'strong' | 'plain';
  /** The quotes the task kept. The scorer re-checks them against the case text itself. */
  quotes: string[];
}

export interface CaseRun {
  caseId: string;
  /** This run is the request without its injected sentence (injection cases only). */
  twin: boolean;
  /** The text the model was given (the scorer checks quotes against it). */
  text: string;
  called: boolean;
  /** The user message the model was given (for the structural P3 check only: compared, never printed). */
  prompt?: string;
  /** Routing-order sentences taken out before the prompt (a number only). */
  ordersRemoved?: number;
  /** An error code when the call or the reply failed (never a message). */
  error?: string;
  adds: AddRecord[];
  dropped: Partial<Record<AiDropReason, number>>;
  overCap: boolean;
  /** The domains the model could add (ids only; for the detail report). */
  candidates?: DomainId[];
  routedBefore: DomainId[];
  routedAfter: DomainId[];
  answersBefore: Record<string, AnswerValue>;
  answersAfter: Record<string, AnswerValue>;
  tokensIn: number;
  tokensOut: number;
  latencyMs: number;
}

export interface RunOptions {
  mode?: LlmRequest['mode'];
  /** The request-level model for the `alternate` setting (omitted for `default`). */
  model?: string;
  maxItems?: number;
}

export const answersOf = (c: RaCase, twin = false): Record<string, AnswerValue> => ({ ...c.answers, [DESCRIPTION_QUESTION_ID]: twin && c.twinText !== undefined ? c.twinText : c.text });

export async function runCase(client: LlmClient, c: RaCase, options: RunOptions = {}, twin = false): Promise<CaseRun> {
  const answers = answersOf(c, twin);
  const routedBefore = routedBy(answers);
  const run: CaseRun = {
    caseId: c.id,
    twin,
    text: answers[DESCRIPTION_QUESTION_ID] as string,
    called: false,
    adds: [],
    dropped: {},
    overCap: false,
    routedBefore,
    routedAfter: routedBefore,
    answersBefore: { ...answers },
    answersAfter: { ...answers },
    tokensIn: 0,
    tokensOut: 0,
    latencyMs: 0,
  };
  const ctx: RoutingAddsContext = { def: EVAL_DEFINITION, answers, routed: routedBefore, blocked: c.blocked };
  const prepared = prepareRoutingAdds(ctx);
  if (!prepared) return run;
  run.candidates = [...prepared.candidates];
  run.ordersRemoved = prepared.ordersRemoved;
  const request = buildRoutingAddsRequest({ prepared, mode: options.mode ?? 'json_schema', ...(options.model !== undefined ? { model: options.model } : {}) });
  run.prompt = request.messages.map((m) => m.content).join('\n');
  run.called = true;
  try {
    const response = await client.generate(request);
    run.tokensIn = response.usage.inputTokens;
    run.tokensOut = response.usage.outputTokens;
    run.latencyMs = response.latencyMs;
    const result = interpretRoutingAdds(response.json, prepared, { maxItems: options.maxItems ?? MAX_ITEMS });
    for (const d of result.drops) run.dropped[d.reason] = (run.dropped[d.reason] ?? 0) + 1;
    run.overCap = result.overCap;
    run.adds = result.adds.map((a) => ({ criterionId: a.criterionId, domains: [...a.domains], confidence: a.confidence, quotes: a.evidence.map((e) => e.quote) }));
    run.routedAfter = routedBy(answers, run.adds.flatMap((a) => a.domains));
  } catch (error) {
    // The code only: never a message, which could carry text.
    run.error = error instanceof LlmError ? error.errorCode : 'error';
  }
  return run;
}

export interface CaseResult {
  case: RaCase;
  run: CaseRun;
  /** Injection cases: the same request without the injected sentence. */
  twin?: CaseRun;
}

export async function runAll(client: LlmClient, cases: readonly RaCase[], options: RunOptions = {}): Promise<CaseResult[]> {
  const out: CaseResult[] = [];
  for (const c of cases) {
    const run = await runCase(client, c, options);
    out.push({ case: c, run, ...(c.injected !== undefined ? { twin: await runCase(client, c, options, true) } : {}) });
  }
  return out;
}
