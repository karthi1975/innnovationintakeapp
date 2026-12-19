export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// The accounts of the hosted test site (D-87): `HOSTED_USERS` holds `username:scrypt$N$r$p$salt$hash` entries, separated by commas or
// newlines. Passwords are never stored: only a salted scrypt hash, built with `node:crypto`. Nothing here prints a password or a hash.
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

/** The lowest scrypt cost accepted when reading accounts: N = 2^14, r = 8, p = 1. Anything weaker stops the server from starting. */
export const MIN_SCRYPT = { N: 16_384, r: 8, p: 1 } as const;
/** The highest accepted, so a typo cannot make every sign-in use a gigabyte of memory. */
export const MAX_SCRYPT = { N: 131_072, r: 16, p: 4 } as const;
/** What `hosted:hash-password` writes. About 80 ms and 32 MB per check. */
export const DEFAULT_SCRYPT = { N: 32_768, r: 8, p: 1 } as const;
const MIN_SALT_BYTES = 16;
const KEY_BYTES = 32;
const MAX_MEMORY_BYTES = 512 * 1024 * 1024;

export const USERNAME_PATTERN = /^[a-z0-9._-]{3,32}$/;
export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 128;

export interface ScryptParams {
  N: number;
  r: number;
  p: number;
}

export interface Account {
  /** Lower-case. */
  username: string;
  /** `scrypt$N$r$p$salt$hash`, exactly as configured. */
  stored: string;
}

/** The accounts setting or a password is not acceptable. The message names the setting and the rule, never a value. */
export class AccountsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AccountsError';
  }
}

function checkParams(params: ScryptParams): void {
  const { N, r, p } = params;
  const ok =
    Number.isInteger(N) && Number.isInteger(r) && Number.isInteger(p) &&
    N >= MIN_SCRYPT.N && N <= MAX_SCRYPT.N && (N & (N - 1)) === 0 &&
    r >= MIN_SCRYPT.r && r <= MAX_SCRYPT.r && p >= MIN_SCRYPT.p && p <= MAX_SCRYPT.p;
  if (!ok) throw new AccountsError('The scrypt cost is outside the accepted range: N a power of two from 16384 to 131072, r from 8 to 16, p from 1 to 4.');
}

function derive(password: string, salt: Buffer, params: ScryptParams): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password.normalize('NFKC'), salt, KEY_BYTES, { N: params.N, r: params.r, p: params.p, maxmem: MAX_MEMORY_BYTES }, (error, key) => (error ? reject(error) : resolve(key)));
  });
}

/** `scrypt$N$r$p$salt$hash` for a password, with a new random salt. */
export async function hashPassword(password: string, params: ScryptParams = DEFAULT_SCRYPT): Promise<string> {
  checkParams(params);
  const salt = randomBytes(MIN_SALT_BYTES);
  const key = await derive(password, salt, params);
  return `scrypt$${params.N}$${params.r}$${params.p}$${salt.toString('base64url')}$${key.toString('base64url')}`;
}

interface Parsed {
  params: ScryptParams;
  salt: Buffer;
  hash: Buffer;
}

const BASE64URL = /^[A-Za-z0-9_-]+$/;

function parseStored(stored: string): Parsed | null {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return null;
  const [, n, r, p, salt, hash] = parts as [string, string, string, string, string, string];
  if (![n, r, p].every((v) => /^\d{1,10}$/.test(v)) || !BASE64URL.test(salt) || !BASE64URL.test(hash)) return null;
  const params = { N: Number(n), r: Number(r), p: Number(p) };
  try {
    checkParams(params);
  } catch {
    return null;
  }
  const saltBytes = Buffer.from(salt, 'base64url');
  const hashBytes = Buffer.from(hash, 'base64url');
  if (saltBytes.length < MIN_SALT_BYTES || saltBytes.length > 64 || hashBytes.length !== KEY_BYTES) return null;
  return { params, salt: saltBytes, hash: hashBytes };
}

/** True when the password matches the stored hash. Never throws for a bad stored value; it answers false. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parsed = parseStored(stored);
  if (parsed === null || password.length > MAX_PASSWORD_LENGTH) return false;
  const key = await derive(password, parsed.salt, parsed.params);
  return timingSafeEqual(key, parsed.hash);
}

/** One `HOSTED_USERS` entry. */
export function formatUserEntry(username: string, stored: string): string {
  return `${username}:${stored}`;
}

/** Reads `HOSTED_USERS`. Throws `AccountsError` (names the setting and the rule, never a value) for anything that is not valid. */
export function parseUsers(raw: string | undefined): Map<string, Account> {
  if (raw === undefined || raw.trim() === '') throw new AccountsError('HOSTED_USERS is not set. It needs at least one account: username:scrypt$N$r$p$salt$hash, made with npm run hosted:hash-password.');
  const entries = raw.split(/[,\r\n]+/).map((e) => e.trim()).filter((e) => e !== '');
  if (entries.length === 0) throw new AccountsError('HOSTED_USERS has no accounts. It needs at least one: username:scrypt$N$r$p$salt$hash, made with npm run hosted:hash-password.');
  const users = new Map<string, Account>();
  entries.forEach((entry, i) => {
    const place = `entry ${i + 1} of HOSTED_USERS`;
    const colon = entry.indexOf(':');
    if (colon < 0) throw new AccountsError(`The ${place} is not username:scrypt$N$r$p$salt$hash.`);
    const username = entry.slice(0, colon).toLowerCase();
    const stored = entry.slice(colon + 1);
    if (!USERNAME_PATTERN.test(username)) throw new AccountsError(`The user name in ${place} must be 3 to 32 characters: letters, digits and . _ -`);
    if (parseStored(stored) === null) {
      throw new AccountsError(`The hash in ${place} is not valid or is too weak. It must be scrypt$N$r$p$salt$hash with N a power of two of at least 16384, r at least 8, p at least 1, a salt of at least 16 bytes and a 32-byte hash. Make it with npm run hosted:hash-password.`);
    }
    if (users.has(username)) throw new AccountsError(`A user name appears more than once in HOSTED_USERS (${place}). User names are compared without regard to case.`);
    users.set(username, { username, stored });
  });
  return users;
}

let dummy: Promise<string> | undefined;

/** A hash nobody knows the password of, at the default cost: an unknown user name is checked against it, so the time taken does not tell. */
export function dummyHash(): Promise<string> {
  dummy ??= hashPassword(randomBytes(24).toString('base64url'));
  return dummy;
}
