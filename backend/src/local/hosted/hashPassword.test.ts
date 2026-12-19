import { describe, expect, it } from 'vitest';
import { parseUsers, verifyPassword } from './gate/accounts.ts';
import { makeEntry } from './hashPassword.ts';

const PW = 'fake-pass-marker-1234';

describe('makeEntry', () => {
  it('makes one HOSTED_USERS entry that parses and verifies, and holds no password', async () => {
    const r = await makeEntry('Carol_X', PW);
    if (!('entry' in r)) throw new Error('expected an entry');
    expect(r.entry.startsWith('carol_x:scrypt$32768$8$1$')).toBe(true);
    expect(r.entry).not.toContain(PW);
    const account = parseUsers(r.entry).get('carol_x');
    expect(account).toBeDefined();
    expect(await verifyPassword(PW, account?.stored ?? '')).toBe(true);
  });

  it('refuses a short or long password and a bad user name, without echoing them', async () => {
    for (const [name, pw] of [['carol', 'short-pass1'], ['carol', 'x'.repeat(129)], ['ab', PW], [undefined, PW], ['bad name', PW]] as const) {
      const r = await makeEntry(name, pw);
      expect('error' in r).toBe(true);
      expect(JSON.stringify(r)).not.toContain(pw);
    }
  });
});
