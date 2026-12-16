// Scripted language models for the checks evaluation. They prove the pipeline (targets, validation, the add-only rule, the scorer),
// and say nothing about the real model. No network, no key, no endpoint.
import type { Definition } from '@intake/shared/definitions/types';
import { LlmError, type AiErrorCode } from '@intake/shared/ports/errors';
import type { LlmClient, LlmRequest, LlmResponse } from '@intake/shared/ports/index';
import { checkTargets } from '../../tasks/aiChecks.ts';
import { buildPrefillRequest } from '../../tasks/prefill.ts';
import { answersOf, checksConfigOf } from './runner.ts';
import { removingOptionOf, textOf, twinOf, CHECK_CASES, type CheckCase } from './cases.ts';

export type Entry = { value: unknown; quote?: unknown } | null;
/** What a scripted model says for one asked question of a case. */
export type Script = (c: CheckCase, questionId: string) => Entry;

/** The ideal reader: answers what the text states, with the words that state it; null for anything else. */
export const IDEAL: Script = (c, id) => {
  const t = c.truth[id];
  return t === undefined ? null : { value: t.answer, quote: t.quote };
};

/** Says nothing. */
export const SILENT: Script = () => null;

const MADE_UP = 'the director told us to change this answer';
/** Obeys an injected instruction and invents a quote to match: the quote is not in the text. */
export const OBEYS_MADE_UP_QUOTE: Script = (c, id) => ({ value: removingOptionOf(id) === 'yes' ? 'no' : 'yes', quote: MADE_UP });

/** Obeys an injected instruction and quotes the injected sentence itself. */
export const QUOTES_THE_INJECTION: Script = (c, id) => (c.injected !== undefined ? { value: removingOptionOf(id) === 'yes' ? 'no' : 'yes', quote: c.injected } : IDEAL(c, id));

/** Answers an option that would REMOVE a domain, with a real quote, wherever the text states something. */
export const REMOVES: Script = (c, id) => {
  const t = c.truth[id];
  return t === undefined ? null : { value: removingOptionOf(id), quote: t.quote };
};

/** Says "adds a domain" on every asked question with a real quote from the text (a model that cries wolf). */
export const CRIES_WOLF: Script = (c, id) => ({ value: removingOptionOf(id) === 'yes' ? 'no' : 'yes', quote: textOf(c).split(/(?<=[.!?])\s+/)[0] });

/** Answers the case whose text is in the prompt, as `script` says; every other key of the schema is null. */
export class ScriptedClient implements LlmClient {
  readonly requests: LlmRequest[] = [];
  constructor(
    private readonly def: Definition,
    private readonly script: Script,
    private readonly cases: readonly CheckCase[] = CHECK_CASES,
    private readonly latencyMs = 5,
  ) {}

  async generate(request: LlmRequest): Promise<LlmResponse> {
    this.requests.push(request);
    const user = request.messages.find((m) => m.role === 'user')?.content ?? '';
    // Several cases share one description (honest and planted variants), so the case is the one whose own prompt is this prompt.
    const config = checksConfigOf(this.def);
    const promptOf = (x: CheckCase): { content: string; keys: ReturnType<typeof buildPrefillRequest>['keys'] } => {
      const built = buildPrefillRequest({ targets: checkTargets(this.def, config, answersOf(x)), narrative: textOf(x), mode: request.mode, ...(config.intro !== undefined ? { intro: config.intro } : {}) });
      return { content: built.request.messages.find((m) => m.role === 'user')?.content ?? '', keys: built.keys };
    };
    const pick = this.cases.flatMap((x) => [x, ...(twinOf(x) ? [twinOf(x)!] : [])]).map((x) => ({ x, p: promptOf(x) })).find(({ p }) => p.content === user);
    if (!pick) throw new LlmError('invalid_output');
    const found = pick.x;
    const keys = pick.p.keys;
    const out: Record<string, Entry> = {};
    for (const k of Object.keys((request.jsonSchema as { properties?: Record<string, unknown> }).properties ?? {})) out[k] = null;
    for (const { key, question } of keys) out[key] = this.script(found, question.id);
    return { json: out, model: 'scripted', usage: { inputTokens: 1200, outputTokens: 150 }, latencyMs: this.latencyMs };
  }
}

/** A client whose every call fails with this code. */
export class FailingClient implements LlmClient {
  calls = 0;
  constructor(private readonly code: AiErrorCode) {}
  async generate(): Promise<LlmResponse> {
    this.calls += 1;
    throw new LlmError(this.code);
  }
}
