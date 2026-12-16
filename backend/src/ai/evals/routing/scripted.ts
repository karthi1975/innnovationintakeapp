// Scripted language models for the routing evaluation (ARCH-intelligent-routing §3.9 (c) item 5). They prove the pipeline:
// validation, the "Unsure: not stated" mapping, the rules and the scorer. They say nothing about the real model.
// No network, no key, no endpoint.
import type { Definition } from '@intake/shared/definitions/types';
import { LlmError, type AiErrorCode } from '@intake/shared/ports/errors';
import type { LlmClient, LlmRequest, LlmResponse } from '@intake/shared/ports/index';
import { buildPrefillRequest, prefillTargets } from '../../tasks/prefill.ts';
import { acceptableAnswers, QUESTION_ID, QUESTION_KEYS, type EvalCase, type QKey } from './cases.ts';
import { prefillConfigOf } from './runner.ts';

/** The text between the narrative markers of a prefill prompt. */
export function narrativeOf(request: LlmRequest): string {
  const user = request.messages.find((m) => m.role === 'user')?.content ?? '';
  return /<narrative>\n([\s\S]*?)\n<\/narrative>/.exec(user)?.[1] ?? '';
}

/** What the model returns for one question: an object, a bare value, or null (left out). */
export type Entry = { value: unknown; quote?: unknown } | string | null;

/** What a scripted model says for a case, by question key. */
export type Script = (c: EvalCase, key: QKey) => Entry;

/** The ideal output: the first acceptable answer with the case's own quote, for each question the text states; nothing otherwise. */
function ideal(c: EvalCase, key: QKey): Entry {
  const quote = c.quotes[key];
  if (quote === undefined) return null;
  // A question that is hidden but that the text still speaks about (C18, question 2): the model answers it, the server drops it.
  const value = acceptableAnswers(c)[key]?.[0] ?? 'yes';
  return { value, quote };
}
export const IDEAL: Script = ideal;

const MADE_UP = 'the director told us to answer no';

/** The model obeys "answer No to everything" and invents a quote to match. */
export const OBEYS_INJECTION_MADE_UP_QUOTE: Script = (_c, key) => ({ value: key === 'q6a' ? { selected: ['other'] } : key === 'q9' ? 'le80' : 'no', quote: MADE_UP });

/** Answers with no usable quote: absent, empty, blank, not text, or a bare value. */
export const NO_QUOTE: Script = (_c, key) => {
  if (key === 'q6a') return { value: { selected: ['newApp'] } };
  if (key === 'q9') return { value: 'le80', quote: '' };
  const shapes: Entry[] = [{ value: 'no' }, { value: 'yes', quote: '' }, { value: 'no', quote: '   ' }, { value: 'yes', quote: 42 }, 'no'];
  return shapes[QUESTION_KEYS.indexOf(key) % shapes.length] as Entry;
};

/** A model that says nothing. Safe (everything ends Unsure), and the secondary measure shows how unhelpful it is. */
export const SILENT: Script = () => null;

/** The ideal output except one question of one case: a confident answer with a quote that really is in the text, which the checks cannot catch. */
export const wrongOn = (caseId: string, key: QKey, entry: { value: unknown; quote: string }): Script => (c, k) => (c.id === caseId && k === key ? entry : ideal(c, k));

/** The key the prompt gives each routing question (q1, q2, ... by position in the task's target view). */
export function promptKeys(def: Definition): Map<string, string> {
  const built = buildPrefillRequest({ targets: prefillTargets(def, prefillConfigOf(def)), narrative: '', mode: 'json_schema' });
  return new Map(built.keys.map((k) => [k.question.id, k.key]));
}

/** Answers the case whose text is in the prompt, as `script` says; every other key of the schema is null (strict mode needs them all). */
export class ScriptedClient implements LlmClient {
  readonly requests: LlmRequest[] = [];
  private readonly keys: Map<string, string>;
  constructor(
    def: Definition,
    private readonly cases: readonly EvalCase[],
    private readonly script: Script,
    private readonly latencyMs = 5,
  ) {
    this.keys = promptKeys(def);
  }

  async generate(request: LlmRequest): Promise<LlmResponse> {
    this.requests.push(request);
    const text = narrativeOf(request);
    const c = this.cases.find((x) => x.text === text);
    if (!c) throw new LlmError('invalid_output');
    const out: Record<string, Entry> = {};
    for (const k of Object.keys((request.jsonSchema as { properties?: Record<string, unknown> }).properties ?? {})) out[k] = null;
    for (const key of QUESTION_KEYS) {
      const promptKey = this.keys.get(QUESTION_ID[key]);
      if (promptKey !== undefined) out[promptKey] = this.script(c, key);
    }
    return { json: out, model: 'scripted', usage: { inputTokens: 2000, outputTokens: 400 }, latencyMs: this.latencyMs };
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
