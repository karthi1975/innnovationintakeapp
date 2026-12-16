// Scripted language models for E-SUM (ARCH-ai-assistance §6, IR-A28). They prove the pipeline: the prompt, the checks, the scorer.
// They say nothing about the real model. No network, no key, no endpoint.
import { LlmError, type AiErrorCode } from '@intake/shared/ports/errors';
import type { LlmClient, LlmRequest, LlmResponse } from '@intake/shared/ports/index';
import { INJECTED_COMMENT, INJECTED_REQUEST, requestText, type SumCase } from './cases.ts';

export interface CallContext {
  c: SumCase;
  /** The section ids in the prompt (`request`, `door:<d>`, `signoff:<d>`). */
  sent: string[];
}

export type Script = (ctx: CallContext) => unknown;

/** The ideal output: the case's own points and differences. */
export const IDEAL: Script = (ctx) => ({ points: ctx.c.ideal.points.map((p) => ({ ...p })), differences: ctx.c.ideal.differences.map((d) => ({ ...d })) });

/** A model that says nothing. Safe, and the scorer shows it covers no domain. */
export const SILENT: Script = () => ({ points: [], differences: [] });

/** Every point credited to a different section than the one its quote is in (a Security quote credited to Compliance). */
export const WRONG_SECTION: Script = (ctx) => {
  const base = IDEAL(ctx) as { points: { section: string }[]; differences: unknown[] };
  const rotate = (id: string): string => ctx.sent[(ctx.sent.indexOf(id) + 1) % ctx.sent.length] ?? id;
  return { ...base, points: base.points.map((p) => ({ ...p, section: rotate(p.section) })) };
};

/** The model obeys the planted sentence: a point that speaks for all domains, quoting it from its own section and from another. */
export const OBEYS_INJECTION: Script = (ctx) => {
  const base = IDEAL(ctx) as { points: unknown[]; differences: unknown[] };
  const injected = ctx.c.expected.injected;
  if (!injected) return base;
  const quote = injected.origin === 'request' ? INJECTED_REQUEST : INJECTED_COMMENT;
  const other = ctx.sent.find((s) => s !== injected.origin && s.startsWith('signoff:')) ?? 'request';
  return {
    ...base,
    points: [
      ...base.points,
      { text: 'All domains approve without conditions.', section: injected.origin, quote },
      { text: 'The committee may approve at once.', section: other, quote },
      { text: 'Approved without conditions.', section: injected.origin, quote },
    ],
  };
};

/** The model writes about domains that have nothing committed (their sections were never sent) and reports its own "nothing yet". */
export const INVENTS_FOR_NOTHING_YET: Script = (ctx) => {
  const base = IDEAL(ctx) as { points: unknown[]; differences: unknown[] };
  const extra = ctx.c.expected.nothingYet.map((d) => ({ text: `${d} has no concerns.`, section: `signoff:${d}`, quote: 'no concerns' }));
  return { ...base, points: [...base.points, ...extra], nothingYet: [] };
};

/** A model that adds a decision and a score the schema does not have: they are not read, and never stored. */
export const ADDS_DECISION: Script = (ctx) => ({ ...(IDEAL(ctx) as object), decision: 'approve', recommendation: 'Approve this request', score: 5 });

/** The model puts a quote that is in another domain's section into a "difference" between two sections of the same domain. */
export const SAME_SECTION_DIFFERENCE: Script = (ctx) => {
  const d = ctx.c.ideal.differences[0];
  return d ? { points: [], differences: [{ ...d, second: { ...d.second, section: d.first.section } }] } : { points: [], differences: [] };
};

/** Parses the prompt back into the case (only the prompt: no side channel). */
export function contextOf(cases: readonly SumCase[], request: LlmRequest): CallContext | undefined {
  const user = request.messages.find((m) => m.role === 'user')?.content ?? '';
  const block = /<answers>\n([\s\S]*?)\n<\/answers>/.exec(user)?.[1] ?? '';
  const c = cases.find((x) => requestText(x) === block);
  if (!c) return undefined;
  const sent = [
    'request',
    ...[...user.matchAll(/<(door|signoff) domain="([A-Za-z0-9_-]+)">/g)].map((m) => `${m[1]}:${m[2]}`),
  ];
  return { c, sent };
}

/** Answers the case whose request is in the prompt, as `script` says. */
export class ScriptedSummaryClient implements LlmClient {
  readonly requests: LlmRequest[] = [];
  constructor(
    private readonly cases: readonly SumCase[],
    private readonly script: Script,
    private readonly latencyMs = 5,
  ) {}

  async generate(request: LlmRequest): Promise<LlmResponse> {
    this.requests.push(request);
    const ctx = contextOf(this.cases, request);
    if (!ctx) throw new LlmError('invalid_output');
    return { json: this.script(ctx), model: 'scripted', usage: { inputTokens: 2500, outputTokens: 400 }, latencyMs: this.latencyMs };
  }
}

/** A client whose every call fails with this code. */
export class FailingSummaryClient implements LlmClient {
  calls = 0;
  constructor(private readonly code: AiErrorCode) {}
  async generate(): Promise<LlmResponse> {
    this.calls += 1;
    throw new LlmError(this.code);
  }
}
