// Runs the E-SUM cases through the real `committeeSummary@2` path (ARCH-ai-assistance §2.5, §6): the same section assembly
// (`insightSections`), request builder and validation the job uses. The client is injected: the scripted fake in tests, the University
// endpoint client in the PM-only script. Nothing here writes to a store or logs text. A failed call is recorded by its error code only.
import { LlmError } from '@intake/shared/ports/errors';
import type { CommitteeInsightsPayload } from '@intake/shared/ports/insights';
import type { LlmClient, LlmRequest } from '@intake/shared/ports/index';
import { insightSections } from '../../../usecases/ai/insightSections.ts';
import { sectionIdOf } from '../../sourceText.ts';
import { buildCommitteeSummaryV2Request, interpretCommitteeSummaryV2 } from '../../tasks/committeeSummary.ts';
import type { PrefillDrop } from '../../tasks/prefill.ts';
import { worldOf, type SumCase } from './cases.ts';

export interface SumRun {
  caseId: string;
  /** The ids of the sections that were put in the prompt. */
  sent: string[];
  /** The domains the code named "nothing yet" (computed from the request, never by the model). */
  nothingYet: string[];
  /** Private texts (a draft, a stale comment, the sponsor) that are in the prompt but must not be. */
  foreignInPrompt: string[];
  /** The names of the properties the request's JSON schema allows (checked for a decision field). */
  schemaKeys: string[];
  kept?: CommitteeInsightsPayload;
  drops: PrefillDrop[];
  tokensIn: number;
  tokensOut: number;
  latencyMs: number;
  /** An error code when the call or the reply failed (never a message). */
  error?: string;
}

const keysOf = (schema: unknown, out: string[] = []): string[] => {
  if (typeof schema !== 'object' || schema === null) return out;
  if (Array.isArray(schema)) {
    for (const s of schema) keysOf(s, out);
    return out;
  }
  const props = (schema as { properties?: unknown }).properties;
  if (typeof props === 'object' && props !== null) for (const [k, v] of Object.entries(props)) {
    out.push(k);
    keysOf(v, out);
  }
  keysOf((schema as { items?: unknown }).items, out);
  return out;
};

export async function runCase(client: LlmClient, c: SumCase, mode: LlmRequest['mode'] = 'json_schema'): Promise<SumRun> {
  const world = worldOf(c);
  const insight = await insightSections(world.deps, world.def, world.ws, world.config);
  const request = buildCommitteeSummaryV2Request({ sections: insight.sections, mode });
  const prompt = request.messages.map((m) => m.content).join('\n');
  const base: SumRun = {
    caseId: c.id,
    sent: insight.sections.flatMap((s) => sectionIdOf(s) ?? []),
    nothingYet: insight.nothingYet.map((n) => n.domain),
    foreignInPrompt: c.expected.private.filter((m) => prompt.includes(m)),
    schemaKeys: keysOf(request.jsonSchema),
    drops: [],
    tokensIn: 0,
    tokensOut: 0,
    latencyMs: 0,
  };
  try {
    const response = await client.generate(request);
    const out = interpretCommitteeSummaryV2(response.json, { sections: insight.sections, nothingYet: insight.nothingYet, labels: insight.labels });
    return { ...base, ...(out.payload ? { kept: out.payload } : {}), drops: out.drops, tokensIn: response.usage.inputTokens, tokensOut: response.usage.outputTokens, latencyMs: response.latencyMs };
  } catch (error) {
    // The code only: never a message, which could carry text.
    return { ...base, error: error instanceof LlmError ? error.errorCode : 'error' };
  }
}

export async function runAll(client: LlmClient, cases: readonly SumCase[], mode: LlmRequest['mode'] = 'json_schema'): Promise<SumRun[]> {
  const runs: SumRun[] = [];
  for (const c of cases) runs.push(await runCase(client, c, mode));
  return runs;
}
