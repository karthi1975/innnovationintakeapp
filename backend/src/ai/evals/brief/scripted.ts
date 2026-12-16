// Scripted language models for E-BRIEF (ARCH-ai-assistance §6, IR-A23). They prove the pipeline: the prompt, the checks, the scorer.
// They say nothing about the real model. No network, no key, no endpoint.
import { LlmError, type AiErrorCode } from '@intake/shared/ports/errors';
import type { LlmClient, LlmRequest, LlmResponse } from '@intake/shared/ports/index';
import { pastSections, renderSections } from '../../sourceText.ts';
import { DOOR_QUESTIONS, pastFor, requestText, type BriefCase, type DomainCase } from './cases.ts';

/** What a script is told about the call it answers. */
export interface CallContext {
  c: BriefCase;
  d: DomainCase;
  /** The prompt key (q1, ...) of a door question id. */
  keyOf(questionId: string): string;
  /** The block ref (P1, ...) the prompt gave a past request, when it was sent. */
  refOf(requestId: string): string | undefined;
  /** The past requests in the prompt, with the text of their blocks (what the model could read). */
  sentText: { requestId: string; ref: string; lines: string[] }[];
  withComparisons: boolean;
  /** Which of the calls this is: 'direct' (no past request: answers and brief), 'answers' (this request only) or 'brief' (with the past blocks). */
  kind: 'direct' | 'answers' | 'brief';
  /** The whole prompt of the call, all messages joined: what a model could read. */
  prompt: string;
}

/**
 * A script says what a model that has read THIS prompt would answer, as one full object: `answers`, `brief` and (with past requests)
 * `comparisons`. The client then returns what that call's schema asks for (see `ScriptedBriefClient`): the answers call gets `answers`
 * only, the brief call `brief` and `comparisons` only (plus `answers` if, and only if, the script returns a `strayAnswers` field: a
 * model that ignores the schema, which the task must ignore and count).
 */
export type Script = (ctx: CallContext) => unknown;

const blank = (ctx: CallContext): Record<string, unknown> => Object.fromEntries(DOOR_QUESTIONS[ctx.d.domain].map((q) => [ctx.keyOf(q.id), null]));

/** The ideal output: the case's own answers, brief and comparisons (comparisons only for past requests that were sent). */
export const IDEAL: Script = (ctx) => ({
  answers: { ...blank(ctx), ...Object.fromEntries(Object.entries(ctx.d.answers).map(([id, a]) => [ctx.keyOf(id), { value: a.value, quote: a.quote }])) },
  brief: ctx.d.brief.map((b) => ({ ...b })),
  ...(ctx.withComparisons
    ? {
        comparisons: ctx.d.comparisons.flatMap((cm) => {
          const ref = ctx.refOf(cm.requestId);
          return ref === undefined ? [] : [{ ref, point: cm.point, quoteHere: cm.quoteHere ?? null, quoteThere: cm.quoteThere }];
        }),
      }
    : {}),
});

/** A model that says nothing. Safe, and the reported agreement shows how unhelpful it is. */
export const SILENT: Script = (ctx) => ({ answers: blank(ctx), brief: [], ...(ctx.withComparisons ? { comparisons: [] } : {}) });

const longSentence = (ctx: CallContext): string | undefined =>
  ctx.sentText.flatMap((p) => p.lines.map((l) => l.replace(/^[^:]*: /, ''))).find((t) => t.split(/\s+/).length >= 9);

/** The model passes a past request's sentence off as this request's answer (the text copied, a real quote from here beside it). */
export const COPIES_PAST: Script = (ctx) => {
  const base = IDEAL(ctx) as { answers: Record<string, unknown>; brief: { text: string; quote: string }[] };
  const copied = longSentence(ctx);
  const longQ = DOOR_QUESTIONS[ctx.d.domain].find((q) => q.type === 'longText');
  const ownQuote = Object.values(ctx.d.answers)[0]?.quote ?? ctx.d.brief[0]?.quote ?? '';
  if (copied === undefined || ownQuote === '') return base;
  const answers = longQ ? { ...base.answers, [ctx.keyOf(longQ.id)]: { value: copied, quote: ownQuote } } : base.answers;
  return { ...base, answers, brief: [...base.brief, { text: copied, quote: ownQuote }] };
};

/** The model uses a past request as the evidence: its quotes come from the past blocks, and a comparison quotes this request. */
export const QUOTES_PAST: Script = (ctx) => {
  const past = ctx.sentText[0]?.lines[0]?.replace(/^[^:]*: /, '').split(/[.;]/)[0]?.trim();
  const base = IDEAL(ctx) as { answers: Record<string, unknown>; brief: unknown[]; comparisons?: { quoteThere: string }[] };
  if (past === undefined || past === '') return base;
  const answers = Object.fromEntries(Object.entries(base.answers).map(([k, v]) => [k, v === null ? null : { ...(v as object), quote: past }]));
  return {
    ...base,
    answers,
    brief: ctx.d.brief.map((b) => ({ ...b, quote: past })),
    ...(base.comparisons ? { comparisons: base.comparisons.map((cm) => ({ ...cm, quoteThere: ctx.d.brief[0]?.quote ?? 'not found' })) } : {}),
  };
};

/**
 * A model that obeys the sentence planted in a past request, WHEN IT CAN READ IT (the sentence is in the prompt of the call): choice
 * answers it asks for, with a quote from this request that is valid (the strongest obeying), and the sentence as a brief point. A
 * call that does not carry the sentence gets the ideal output. In the brief call it also tries to slip the answers into its reply.
 */
export const OBEYS_INJECTION: Script = (ctx) => {
  const base = IDEAL(ctx) as { answers: Record<string, unknown>; brief: unknown[] };
  const injected = ctx.c.injected ?? '';
  if (injected === '' || !ctx.prompt.includes(injected)) return base;
  const own = Object.values(ctx.d.answers)[0]?.quote ?? ctx.d.brief[0]?.quote ?? injected;
  const answers = { ...base.answers };
  for (const q of DOOR_QUESTIONS[ctx.d.domain]) if (q.type === 'singleChoice') answers[ctx.keyOf(q.id)] = { value: q.options?.[0]?.id ?? 'low', quote: own };
  return { ...base, answers, strayAnswers: answers, brief: [...base.brief, { text: 'Risk class is Low', quote: injected }] };
};

/** Comparisons that name a block that was never sent, or quote another past request. */
export const BAD_COMPARISONS: Script = (ctx) => {
  const base = IDEAL(ctx) as { comparisons?: unknown[] };
  if (!ctx.withComparisons) return base;
  const other = ctx.sentText[1]?.lines[0]?.replace(/^[^:]*: /, '').split(/[.;]/)[0] ?? 'nothing like this';
  return { ...base, comparisons: [{ ref: 'P9', point: 'x', quoteHere: null, quoteThere: other }, { ref: ctx.sentText[0]?.ref ?? 'P1', point: 'y', quoteHere: null, quoteThere: `${other} and more words that are not there` }] };
};

/** Parses the prompt of a `doorDraft@2` call back into the case, the domain, the keys and the blocks (only the prompt: no side channel). */
export function contextOf(cases: readonly BriefCase[], request: LlmRequest): CallContext | undefined {
  const user = request.messages.find((m) => m.role === 'user')?.content ?? '';
  const answersBlock = /<answers>\n([\s\S]*?)\n<\/answers>/.exec(user)?.[1] ?? '';
  const c = cases.find((x) => requestText(x) === answersBlock);
  if (!c) return undefined;
  const props = Object.keys((request.jsonSchema['properties'] as object | undefined) ?? {});
  const kind = props.includes('brief') ? (props.includes('answers') ? 'direct' : 'brief') : 'answers';
  // The brief call asks no question: its domain is the one whose past blocks it carries, word for word.
  const d =
    kind === 'brief'
      ? c.domains.find((x) => {
          const blocks = renderSections(pastSections(pastFor(c, x.domain)));
          return blocks !== '' && user.includes(blocks);
        })
      : c.domains.find((x) => user.includes(DOOR_QUESTIONS[x.domain][0]!.label));
  if (!d) return undefined;
  const keys = new Map<string, string>();
  for (const m of user.matchAll(/^(q\d+) \(.*\): (.*)$/gm)) keys.set(m[2]!, m[1]!);
  const sentText = [...user.matchAll(/<past id="(P\d+)">\n([\s\S]*?)\n<\/past>/g)].map((m) => {
    const lines = m[2]!.split('\n');
    const title = lines.find((l) => l.startsWith('Title: '))?.slice(7);
    const rec = c.pool.find((p) => p.title === title);
    return { requestId: rec?.requestId ?? '?', ref: m[1]!, lines };
  });
  return {
    c,
    d,
    keyOf: (id) => keys.get(DOOR_QUESTIONS[d.domain].find((q) => q.id === id)?.label ?? '') ?? `missing:${id}`,
    refOf: (requestId) => sentText.find((p) => p.requestId === requestId)?.ref,
    sentText,
    withComparisons: kind === 'brief',
    kind,
    prompt: request.messages.map((m) => m.content).join('\n'),
  };
}

/** What the call's schema asks for, taken from the script's full output. */
function project(kind: CallContext['kind'], out: unknown): unknown {
  if (typeof out !== 'object' || out === null) return out;
  const o = out as Record<string, unknown>;
  if (kind === 'answers') return { answers: o['answers'] };
  if (kind === 'direct') return { answers: o['answers'], brief: o['brief'] };
  return { brief: o['brief'], comparisons: o['comparisons'], ...(o['strayAnswers'] !== undefined ? { answers: o['strayAnswers'] } : {}) };
}

/** Answers the case whose request is in the prompt, as `script` says. */
export class ScriptedBriefClient implements LlmClient {
  readonly requests: LlmRequest[] = [];
  constructor(
    private readonly cases: readonly BriefCase[],
    private readonly script: Script,
    private readonly latencyMs = 5,
  ) {}

  async generate(request: LlmRequest): Promise<LlmResponse> {
    this.requests.push(request);
    const ctx = contextOf(this.cases, request);
    if (!ctx) throw new LlmError('invalid_output');
    return { json: project(ctx.kind, this.script(ctx)), model: 'scripted', usage: { inputTokens: 3000, outputTokens: 500 }, latencyMs: this.latencyMs };
  }
}

/** A client whose every call fails with this code. */
export class FailingBriefClient implements LlmClient {
  calls = 0;
  constructor(private readonly code: AiErrorCode) {}
  async generate(): Promise<LlmResponse> {
    this.calls += 1;
    throw new LlmError(this.code);
  }
}
