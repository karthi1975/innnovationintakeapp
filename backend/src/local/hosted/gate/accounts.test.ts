import { describe, expect, it } from 'vitest';
import { AccountsError, MIN_SCRYPT, formatUserEntry, hashPassword, parseUsers, verifyPassword } from './accounts.ts';

const PW = 'fake-pass-marker-1234';
const FAST = { N: MIN_SCRYPT.N, r: MIN_SCRYPT.r, p: MIN_SCRYPT.p };

describe('hashPassword and verifyPassword', () => {
  it('round-trips and rejects a wrong password', async () => {
    const stored = await hashPassword(PW, FAST);
    expect(stored.startsWith('scrypt$16384$8$1$')).toBe(true);
    expect(stored).not.toContain(PW);
    expect(await verifyPassword(PW, stored)).toBe(true);
    expect(await verifyPassword(`${PW}x`, stored)).toBe(false);
  });

  it('uses a new salt each time', async () => {
    expect(await hashPassword(PW, FAST)).not.toBe(await hashPassword(PW, FAST));
  });

  it('refuses parameters below the floor', async () => {
    await expect(hashPassword(PW, { N: 8192, r: 8, p: 1 })).rejects.toThrow(AccountsError);
  });
});

describe('parseUsers', () => {
  it('parses entries separated by commas or newlines and lower-cases the names', async () => {
    const a = await hashPassword(PW, FAST);
    const b = await hashPassword(PW, FAST);
    const users = parseUsers(`Alice.Test:${a}\n bob-2:${b} ,`);
    expect([...users.keys()]).toEqual(['alice.test', 'bob-2']);
    expect(users.get('alice.test')?.stored).toBe(a);
  });

  it('formats an entry that parses back', async () => {
    const entry = formatUserEntry('carol_x', await hashPassword(PW, FAST));
    expect(parseUsers(entry).has('carol_x')).toBe(true);
  });

  const good = async (): Promise<string> => hashPassword(PW, FAST);

  it.each([
    ['missing', undefined],
    ['empty', ''],
    ['only separators', ' , \n ,'],
  ])('refuses %s', (_n, value) => {
    expect(() => parseUsers(value)).toThrow(/HOSTED_USERS/);
  });

  it('refuses a malformed entry without echoing it', async () => {
    const stored = await good();
    for (const bad of ['nocolon', `ab:${stored}`, `UPPER CASE:${stored}`, `${'x'.repeat(33)}:${stored}`, 'alice:plaintextpassword', `alice:${stored}$extra`, `alice:${stored.replace('scrypt', 'bcrypt')}`]) {
      let message = '';
      try {
        parseUsers(bad);
      } catch (e) {
        message = (e as Error).message;
      }
      expect(message, bad).toMatch(/HOSTED_USERS/);
      expect(message).not.toContain('plaintextpassword');
      expect(message).not.toContain(stored);
    }
  });

  it('refuses a duplicate user name, ignoring case', async () => {
    const stored = await good();
    expect(() => parseUsers(`alice:${stored},ALICE:${stored}`)).toThrow(/more than once/);
  });

  it('refuses weak scrypt parameters', async () => {
    const stored = await good();
    const [, , r, p, salt, hash] = stored.split('$');
    for (const weak of [`scrypt$8192$${r}$${p}$${salt}$${hash}`, `scrypt$16384$4$${p}$${salt}$${hash}`, `scrypt$16384$${r}$0$${salt}$${hash}`, `scrypt$16000$${r}$${p}$${salt}$${hash}`, `scrypt$16384$${r}$${p}$${'AAAA'}$${hash}`, `scrypt$16384$${r}$${p}$${salt}$${'AAAA'}`]) {
      expect(() => parseUsers(`alice:${weak}`)).toThrow(/HOSTED_USERS/);
    }
  });

  it('refuses parameters so large they would exhaust memory', async () => {
    const stored = await good();
    const [, , r, p, salt, hash] = stored.split('$');
    expect(() => parseUsers(`alice:scrypt$1073741824$${r}$${p}$${salt}$${hash}`)).toThrow(/HOSTED_USERS/);
  });
});
