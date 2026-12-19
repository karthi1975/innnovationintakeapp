// `SecretProvider` over the process environment (the hosted test site: ARCH-hosted-test §6). It exposes only the names it is given,
// so a setting that is not a secret can never be read through it. Values are copied once, at construction, and never logged,
// printed or serialised.
import type { SecretProvider } from '@intake/shared/ports/index';

export class ProcessEnvProvider implements SecretProvider {
  readonly #values = new Map<string, string>();

  constructor(env: Readonly<Record<string, string | undefined>>, allowedNames: readonly string[]) {
    for (const name of allowedNames) {
      const value = env[name];
      if (value !== undefined && value !== '') this.#values.set(name, value);
    }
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
    return `ProcessEnvProvider(${this.#values.size} names)`;
  }
}
