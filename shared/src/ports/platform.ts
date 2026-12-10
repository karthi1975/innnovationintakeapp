// Identity, directory, secrets, time and id ports.
import type { AuthContext } from './models.ts';

/** What the authenticator may look at: headers only, names lower-cased. */
export interface AuthRequest {
  headers: Readonly<Record<string, string | undefined>>;
}

/**
 * Turns a request into a caller.
 *
 * Contract: returns the `AuthContext` for a valid credential, or null for a missing, malformed,
 * expired or wrong-audience one. Never throws for bad credentials. A caller without the required
 * access-group membership is also null (group membership is mandatory, not optional).
 */
export interface Authenticator {
  authenticate(request: AuthRequest): Promise<AuthContext | null>;
}

export interface Person {
  oid: string;
  displayName: string;
  mail: string;
  department?: string;
}

/**
 * Directory lookup for the sponsor search (browser side).
 *
 * Contract: `search` returns at most a small page of people matching the text, best first, and an
 * empty list for blank or too-short text. `me` returns the signed-in person.
 */
export interface DirectoryClient {
  search(text: string): Promise<Person[]>;
  me(): Promise<Pick<Person, 'displayName' | 'mail' | 'department'>>;
}

/**
 * Named secrets.
 *
 * Contract: `get` resolves the value or null when the name is unset (callers decide whether that
 * is fatal, e.g. AI becomes `not_configured`). Values may be cached per container. The value is
 * never logged.
 */
export interface SecretProvider {
  get(name: string): Promise<string | null>;
}

/**
 * Time source.
 *
 * Contract: `now()` is an ISO-8601 UTC string that never goes backwards within one instance.
 */
export interface Clock {
  now(): string;
}

/**
 * Identifier source.
 *
 * Contract: `ulid()` returns a 26-character Crockford-base32 id; ids from one instance sort in
 * creation order and are unique.
 */
export interface IdGenerator {
  ulid(): string;
}
