export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// A tiny HTTP client for the smoke test: one call as one person, and plain readers for the answer. It talks to one base address
// only; the smoke test also installs the network guard, so nothing else can be reached.

export type Json = Record<string, unknown>;

export interface Reply {
  status: number;
  body: unknown;
}

/** A step failed. The message already says which step and why, in plain words. */
export class SmokeFailure extends Error {
  constructor(readonly step: string, readonly detail: string) {
    super(`Smoke test stopped at "${step}": ${detail}`);
    this.name = 'SmokeFailure';
  }
}

export const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Reads `body.a.b.c`; undefined when any part is missing. */
export function at(body: unknown, ...path: (string | number)[]): unknown {
  let here: unknown = body;
  for (const key of path) {
    if (Array.isArray(here) && typeof key === 'number') here = here[key];
    else if (isObject(here) && typeof key === 'string') here = here[key];
    else return undefined;
  }
  return here;
}

export const textAt = (body: unknown, ...path: (string | number)[]): string | undefined => {
  const v = at(body, ...path);
  return typeof v === 'string' ? v : undefined;
};
export const numberAt = (body: unknown, ...path: (string | number)[]): number | undefined => {
  const v = at(body, ...path);
  return typeof v === 'number' ? v : undefined;
};
export const listAt = (body: unknown, ...path: (string | number)[]): unknown[] => {
  const v = at(body, ...path);
  return Array.isArray(v) ? v : [];
};

/** What the server said went wrong, in its own words (the error envelope's message, plus any reasons it lists). */
export function sayError(reply: Reply): string {
  const message = textAt(reply.body, 'error', 'message');
  const blocked = listAt(reply.body, 'error', 'blockedBy').filter((x): x is string => typeof x === 'string');
  const text = [message, ...blocked.filter((b) => b !== message)].filter((x) => x !== undefined && x !== '').join(' ');
  return text === '' ? `HTTP ${reply.status}` : `HTTP ${reply.status}: ${text}`;
}

export interface CallOptions {
  /** Extra headers (for example the ones a signed upload carries). */
  headers?: Record<string, string>;
  /** Raw bytes instead of JSON. */
  bytes?: Uint8Array;
}

export class Http {
  constructor(readonly base: string) {}

  /** One call as one person (`null` = nobody chose a person). */
  async call(persona: string | null, method: string, path: string, body?: unknown, options: CallOptions = {}): Promise<Reply> {
    const headers: Record<string, string> = { ...(persona !== null ? { 'X-Local-Persona': persona } : {}), ...(options.headers ?? {}) };
    let payload: string | Uint8Array | undefined;
    if (options.bytes !== undefined) payload = options.bytes;
    else if (body !== undefined) {
      headers['content-type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    const target = path.startsWith('http') ? path : `${this.base}${path}`;
    const res = await fetch(target, { method, headers, ...(payload !== undefined ? { body: typeof payload === 'string' ? payload : Buffer.from(payload) } : {}) });
    const text = await res.text();
    let parsed: unknown = null;
    if (text !== '') {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = text;
      }
    }
    return { status: res.status, body: parsed };
  }
}

export const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
