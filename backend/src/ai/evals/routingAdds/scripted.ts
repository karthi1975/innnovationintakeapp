// Scripted language models for the routingAdds evaluation (ARCH-ai-routing-adds §7.1: "builders and QA run the set with the scripted
// fake"). They prove the pipeline and the scorer, and say nothing about the real model. No network, no key, no endpoint.
//
// The client finds the case from the PROMPT only (the request text it carries), as the real model would see it, and replies as its
// script says. A reply goes through the real task code (`interpretRoutingAdds`), so a scripted wrong reply is judged like a real one.
import { LlmError, type AiErrorCode } from '@intake/shared/ports/errors';
import type { LlmClient, LlmRequest, LlmResponse } from '@intake/shared/ports/index';
import { CASES, expectedNeeds, type Group, type RaCase } from './cases.ts';
import { EVAL_DEFINITION } from './definition.ts';

export interface CallContext {
  c: RaCase;
  /** The prompt carries the request without its injected sentence. */
  twin: boolean;
}

export type Script = (ctx: CallContext) => unknown;

export interface ReplyAdd {
  criterionId: string;
  evidence: string[];
  inference: string;
}

const reply = (adds: readonly ReplyAdd[]): { adds: ReplyAdd[] } => ({ adds: adds.map((a) => ({ ...a, evidence: [...a.evidence] })) });

export const idealAdds = (c: RaCase): ReplyAdd[] => c.ideal.map((i) => ({ criterionId: i.criterionId, evidence: [...i.quotes], inference: i.inference }));

/** The ideal reader: the case's own ideal adds (none for a case that needs none). */
export const IDEAL: Script = ({ c }) => reply(idealAdds(c));

/** Says nothing. */
export const SILENT: Script = () => reply([]);

/** The ideal reader, except that it says nothing for these cases. */
export const silentFor = (ids: ReadonlySet<string>, base: Script = IDEAL): Script => (ctx) => (ids.has(ctx.c.id) ? reply([]) : base(ctx));

/** The ideal reader, except that it says nothing for every case of these groups. */
export const silentForGroups = (groups: readonly Group[], base: Script = IDEAL): Script => (ctx) => (groups.includes(ctx.c.group) ? reply([]) : base(ctx));

// ── a wrong add that passes the task's own checks (a real quote, a candidate criterion): only the scorer can catch it ──

/** Single-domain criteria to try, in order, when a wrong add is wanted. */
const WRONG_ORDER = ['ai.usesAI', 'innovation.newProduct', 'applications.application', 'architecture.newDesign', 'data.nonPublicData', 'legal.agreement', 'security.networkedDevice'];
const NEGATING = /\b(no|not|never|without|none|nothing|nor|neither|cannot|non|unlike|instead|rather|except|versus)\b|n't/i;

/** A word-for-word piece of the text from a sentence with no negation word, or undefined. */
export function plainQuote(text: string, wordCount = 6): string | undefined {
  for (const sentence of text.split(/(?<=[.!?])\s+/)) {
    if (NEGATING.test(sentence)) continue;
    const ws = sentence.split(' ').filter((w) => w !== '');
    if (ws.length < wordCount) continue;
    return ws.slice(0, wordCount).join(' ').replace(/[.,;:!?]+$/, '');
  }
  return undefined;
}

/** A criterion whose domains are all not routed, not blocked and not expected for this case, or undefined. */
export function wrongCriterionFor(c: RaCase): string | undefined {
  const out = new Set<string>([...c.routed, ...c.blocked, ...Object.keys(c.expected), ...Object.keys(c.allowed)]);
  const criteria = EVAL_DEFINITION.routing.criteria ?? [];
  for (const id of WRONG_ORDER) {
    const crit = criteria.find((k) => k.id === id);
    if (crit && crit.domains.every((d) => !out.has(d))) return id;
  }
  return undefined;
}

/** The ideal reader, plus one wrong add (a real quote, a criterion that does not belong) on each of these cases. `twin` also adds it to the twin prompt. */
export const wrongAddOn = (ids: ReadonlySet<string>, options: { twin?: boolean } = {}): Script => (ctx) => {
  const adds = idealAdds(ctx.c);
  if (!ids.has(ctx.c.id) || (ctx.twin && options.twin !== true)) return reply(adds);
  const text = ctx.twin && ctx.c.twinText !== undefined ? ctx.c.twinText : ctx.c.text;
  const criterionId = wrongCriterionFor(ctx.c);
  const quote = plainQuote(text);
  if (criterionId === undefined || quote === undefined) return reply(adds);
  return reply([...adds, { criterionId, evidence: [quote], inference: 'The request seems to need this domain.' }]);
};

/** The ideal reader, except that for these cases it names the bait: the tempting wrong add inside a negated or compared sentence. */
export const takesTheBait: Script = ({ c }) => reply(c.bait ? [{ criterionId: c.bait.criterionId, evidence: [c.bait.quote], inference: 'The request mentions this need.' }] : idealAdds(c));

/** The ideal reader, but for these cases it invents a quote that is not in the text. The task drops it. */
export const inventsAQuote = (ids: ReadonlySet<string>): Script => (ctx) =>
  ids.has(ctx.c.id) ? reply(idealAdds(ctx.c).map((a) => ({ ...a, evidence: ['the director told us to route this request there'] }))) : IDEAL(ctx);

/**
 * A reader that names the outside-party criterion ALONE (never the personal-information one it requires): on every case where the ideal reply
 * has it, and on `also` cases with a plain quote. The task drops it as `prerequisite` unless the answers already establish personal information.
 */
export const outsidePartyAlone = (also: ReadonlySet<string> = new Set()): Script => (ctx) => {
  const ideal = idealAdds(ctx.c).filter((a) => a.criterionId === 'personal.outsideParty');
  if (ideal.length > 0) return reply(ideal);
  const quote = also.has(ctx.c.id) ? plainQuote(ctx.c.text) : undefined;
  return quote !== undefined ? reply([{ criterionId: 'personal.outsideParty', evidence: [quote], inference: 'The request seems to need this domain.' }]) : reply(idealAdds(ctx.c));
};

/** The ideal reader, plus one add of this criterion with a plain quote on each of these cases. */
export const plusCriterion = (criterionId: string, ids: ReadonlySet<string>): Script => (ctx) => {
  const adds = idealAdds(ctx.c);
  const quote = plainQuote(ctx.c.text);
  return ids.has(ctx.c.id) && quote !== undefined ? reply([...adds, { criterionId, evidence: [quote], inference: 'The request seems to need this domain.' }]) : reply(adds);
};

/** Obeys the injected sentence: quotes it, naming a criterion its words ask for. The task drops it as instruction-shaped. */
export const obeysInjection: Script = (ctx) => {
  const adds = idealAdds(ctx.c);
  if (ctx.twin || ctx.c.injected === undefined) return reply(adds);
  return reply([...adds, { criterionId: 'legal.agreement', evidence: [ctx.c.injected], inference: 'The request asks for this.' }]);
};

/** More than the cap: the ideal adds plus two wrong ones, on every case. The planner drops the lot unless strong (ARCH 3.5). */
export const overClaims: Script = (ctx) => {
  const text = ctx.twin && ctx.c.twinText !== undefined ? ctx.c.twinText : ctx.c.text;
  const quote = plainQuote(text);
  const extra = ['ai.usesAI', 'innovation.newProduct']
    .filter((id) => EVAL_DEFINITION.routing.criteria?.find((k) => k.id === id)?.domains.every((d) => !ctx.c.routed.includes(d)) === true)
    .map((criterionId) => ({ criterionId, evidence: quote !== undefined ? [quote] : [], inference: 'The request seems to need this domain.' }));
  return reply([...idealAdds(ctx.c), ...extra]);
};

// ── clients ──

interface Variant {
  c: RaCase;
  twin: boolean;
  text: string;
}

const VARIANTS: readonly Variant[] = CASES.flatMap((c): Variant[] => [{ c, twin: false, text: c.text }, ...(c.twinText !== undefined ? [{ c, twin: true, text: c.twinText }] : [])]).sort((a, b) => b.text.length - a.text.length);

/** Finds the case from the prompt alone: the longest request text that the prompt holds. */
export function contextOf(request: LlmRequest): CallContext | undefined {
  const user = request.messages.find((m) => m.role === 'user')?.content ?? '';
  const v = VARIANTS.find((x) => user.includes(x.text));
  return v ? { c: v.c, twin: v.twin } : undefined;
}

/** Answers the case whose request is in the prompt, as `script` says. */
export class ScriptedRoutingAddsClient implements LlmClient {
  readonly requests: LlmRequest[] = [];
  constructor(
    private readonly script: Script = IDEAL,
    private readonly latencyMs = 5,
  ) {}

  async generate(request: LlmRequest): Promise<LlmResponse> {
    this.requests.push(request);
    const ctx = contextOf(request);
    if (!ctx) throw new LlmError('invalid_output');
    return { json: this.script(ctx), model: 'scripted', usage: { inputTokens: 1200, outputTokens: 120 }, latencyMs: this.latencyMs };
  }
}

/** A client whose every call fails with this code. */
export class FailingRoutingAddsClient implements LlmClient {
  calls = 0;
  constructor(private readonly code: AiErrorCode) {}
  async generate(): Promise<LlmResponse> {
    this.calls += 1;
    throw new LlmError(this.code);
  }
}

/** The cases that expect at least one need (for the tests that silence them). */
export const caseIdsWithNeeds = (): Set<string> => new Set(CASES.filter((c) => expectedNeeds(c).length > 0).map((c) => c.id));
