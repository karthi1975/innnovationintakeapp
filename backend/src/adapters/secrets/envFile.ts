// `SecretProvider` over a gitignored `.env` file (local run only; ARCH "Secrets"). The file is read once, at
// construction, into memory. Values are never logged, printed or serialised.
import { existsSync, readFileSync } from 'node:fs';
import type { SecretProvider } from '@intake/shared/ports/index';

/** `NAME=value` lines; blank lines and `#` comments are skipped; one pair of matching quotes is removed. */
export function parseEnvFile(text: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) continue;
    const m = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(line);
    if (!m) continue;
    let value = (m[2] ?? '').trim();
    if (value.length >= 2 && (value[0] === '"' || value[0] === "'") && value.endsWith(value[0] as string)) value = value.slice(1, -1);
    out.set(m[1] as string, value);
  }
  return out;
}

export class EnvFileProvider implements SecretProvider {
  readonly #values: Map<string, string>;

  /** A missing file is an empty provider: every name is null and AI jobs fail with `not_configured`. */
  constructor(path: string) {
    this.#values = existsSync(path) ? parseEnvFile(readFileSync(path, 'utf8')) : new Map();
  }

  async get(name: string): Promise<string | null> {
    return this.#values.get(name) ?? null;
  }

  /** The names that are set, never the values. */
  names(): string[] {
    return [...this.#values.keys()];
  }

  toJSON(): { names: string[] } {
    return { names: this.names() };
  }

  toString(): string {
    return `EnvFileProvider(${this.#values.size} names)`;
  }
}
