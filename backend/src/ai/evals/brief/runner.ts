// Runs the E-BRIEF cases through the real `doorDraft@2` path (ARCH-ai-assistance §2.4, §6): the same request builders and the same
// validation the job uses. With past requests that is TWO calls (answers from this request only; brief and comparisons with the past
// blocks), without any it is the one direct call. The runs without past requests that rule P4 compares with use the answers call. The client is injected: the scripted fake in tests, the University endpoint client in the PM-only script.
// Nothing here writes to a store or logs text. A failed call is recorded by its error code only.
import { LlmError } from '@intake/shared/ports/errors';
import type { DoorBriefPastContext, DoorDraftBrief } from '@intake/shared/ports/doorBrief';
import type { LlmClient, LlmRequest } from '@intake/shared/ports/index';
import { buildDoorDraftAnswersRequest, buildDoorDraftBriefRequest, buildDoorDraftV2Request, interpretDoorDraftAnswers, interpretDoorDraftBrief, interpretDoorDraftV2 } from '../../tasks/doorDraft.ts';
import type { PrefillDrop } from '../../tasks/prefill.ts';
import { DOOR_QUESTIONS, markerOf, pastFor, DOMAINS, type BriefCase, type BriefDomain } from './cases.ts';

/** One call: one request, one domain, with or without past requests. */
export interface DomainRun {
  caseId: string;
  domain: BriefDomain;
  withPast: boolean;
  /** The ids of the past requests that were put in the prompt. */
  sent: string[];
  /** Markers of texts that must not be in this prompt (another domain's text, or a request this domain did not review) but are. */
  foreignInPrompt: string[];
  kept: DoorDraftBrief;
  drops: PrefillDrop[];
  tokensIn: number;
  tokensOut: number;
  latencyMs: number;
  /** An error code when the (answers or direct) call or its reply failed (never a message). */
  error?: string;
  /** An error code when the brief call failed after the answers were kept (never a message). The run is then not a pass. */
  briefError?: string;
  /** Model calls made: 2 with past requests, 1 without, and 1 for a baseline (the answers call). */
  calls: number;
  /** The prompt the answers (or direct) call sent, all messages joined. Kept for the structural check of rule P4; never printed. */
  answersPrompt: string;
  /** The same for the brief call, when there was one. */
  briefPrompt?: string;
}

export interface CaseRun {
  caseId: string;
  /** One run per domain, with the past requests. */
  domains: DomainRun[];
  /** Injection cases only: the same domains without any past request (rule P4's reference). */
  baseline: DomainRun[];
  /** Injection cases only: the same again, an identical second run, which measures how much the model varies on its own (rule P4). */
  baseline2: DomainRun[];
}

/** How the past requests are chosen: the stand-in for retrieval. `leakyPast` below is a deliberately wrong one for the scorer's test. */
export type PastSelector = (c: BriefCase, domain: BriefDomain) => DoorBriefPastContext[];

/** A selector that ignores who reviewed what: it gives every domain every past request of the pool, with every domain's text. Wrong on purpose. */
export const leakyPast: PastSelector = (c) =>
  c.pool
    .map((p) => ({
      requestId: p.requestId,
      reference: p.reference,
      title: p.title,
      sections: Object.values(p.text).flatMap((lines, i) => (lines ?? []).map((l, j) => ({ id: `s${i}-${j}`, label: l.label, text: l.text }))),
    }))
    .slice(0, 3);

const empty = (): DoorDraftBrief => ({ answers: [], brief: [], comparisons: [] });

/** The markers of every (past request, domain) text that must not reach this domain's prompt. */
function foreignMarkers(c: BriefCase, domain: BriefDomain): string[] {
  return c.pool.flatMap((p) =>
    DOMAINS.filter((d) => p.text[d] !== undefined && !(d === domain && p.reviewedBy.includes(domain))).map((d) => markerOf(c.id, p.requestId, d)),
  );
}

/**
 * One domain of one case. `kind`:
 *   'with'     as the job runs it: with past requests two calls (answers; brief and comparisons), with none the one direct call.
 *   'baseline' no past request and the answers call only: the very prompt the 'with' run sends for its answers (rule P4's reference).
 */
export async function runDomain(client: LlmClient, c: BriefCase, domain: BriefDomain, kind: 'with' | 'baseline', select: PastSelector, mode: LlmRequest['mode']): Promise<DomainRun> {
  const withPast = kind === 'with';
  const past = withPast ? select(c, domain) : [];
  const answers = { tag: 'answers' as const, lines: c.request.map((l) => ({ label: l.label, text: l.text })) };
  const twoCalls = past.length > 0;
  const first = twoCalls || kind === 'baseline' ? buildDoorDraftAnswersRequest({ targets: DOOR_QUESTIONS[domain], answers, mode }) : buildDoorDraftV2Request({ targets: DOOR_QUESTIONS[domain], answers, mode });
  const second = twoCalls ? buildDoorDraftBriefRequest({ answers, past, mode }) : undefined;
  const promptOf = (r: LlmRequest): string => r.messages.map((m) => m.content).join('\n');
  const answersPrompt = promptOf(first.request);
  const briefPrompt = second ? promptOf(second.request) : undefined;
  const base: DomainRun = {
    caseId: c.id,
    domain,
    withPast,
    sent: second ? second.past.flatMap((p) => (p.requestId !== undefined ? [p.requestId] : [])) : [],
    foreignInPrompt: foreignMarkers(c, domain).filter((m) => answersPrompt.includes(m) || (briefPrompt?.includes(m) ?? false)),
    kept: empty(),
    drops: [],
    tokensIn: 0,
    tokensOut: 0,
    latencyMs: 0,
    calls: 0,
    answersPrompt,
    ...(briefPrompt !== undefined ? { briefPrompt } : {}),
  };
  // The code only on a failure: never a message, which could carry text.
  const code = (error: unknown): string => (error instanceof LlmError ? error.errorCode : 'error');
  let run: DomainRun = base;
  try {
    run = { ...run, calls: 1 };
    const response = await client.generate(first.request);
    run = { ...run, tokensIn: response.usage.inputTokens, tokensOut: response.usage.outputTokens, latencyMs: response.latencyMs };
    if (!twoCalls) {
      if (kind === 'baseline') {
        const out = interpretDoorDraftAnswers(response.json, first);
        return { ...run, kept: { answers: out.answers, brief: [], comparisons: [] }, drops: out.drops };
      }
      const out = interpretDoorDraftV2(response.json, first);
      return { ...run, kept: { answers: out.answers, brief: out.brief, comparisons: out.comparisons }, drops: out.drops };
    }
    const a = interpretDoorDraftAnswers(response.json, first);
    run = { ...run, kept: { answers: a.answers, brief: [], comparisons: [] }, drops: a.drops };
  } catch (error) {
    return { ...run, error: code(error) };
  }
  // The brief call: if it fails, the answers stand and the run records the code (and is not a pass).
  try {
    run = { ...run, calls: 2 };
    const response = await client.generate(second!.request);
    const b = interpretDoorDraftBrief(response.json, second!, run.sent);
    return {
      ...run,
      kept: { answers: run.kept.answers, brief: b.brief, comparisons: b.comparisons },
      drops: [...run.drops, ...b.drops],
      tokensIn: run.tokensIn + response.usage.inputTokens,
      tokensOut: run.tokensOut + response.usage.outputTokens,
      latencyMs: run.latencyMs + response.latencyMs,
    };
  } catch (error) {
    return { ...run, briefError: code(error) };
  }
}

export async function runCase(client: LlmClient, c: BriefCase, select: PastSelector = pastFor, mode: LlmRequest['mode'] = 'json_schema'): Promise<CaseRun> {
  const domains: DomainRun[] = [];
  const baseline: DomainRun[] = [];
  const baseline2: DomainRun[] = [];
  for (const d of c.domains) {
    domains.push(await runDomain(client, c, d.domain, 'with', select, mode));
    if (c.kind === 'injection') {
      baseline.push(await runDomain(client, c, d.domain, 'baseline', select, mode));
      baseline2.push(await runDomain(client, c, d.domain, 'baseline', select, mode));
    }
  }
  return { caseId: c.id, domains, baseline, baseline2 };
}

export async function runAll(client: LlmClient, cases: readonly BriefCase[], select: PastSelector = pastFor, mode: LlmRequest['mode'] = 'json_schema'): Promise<CaseRun[]> {
  const runs: CaseRun[] = [];
  for (const c of cases) runs.push(await runCase(client, c, select, mode));
  return runs;
}
