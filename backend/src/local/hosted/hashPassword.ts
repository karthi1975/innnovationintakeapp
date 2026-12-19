export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// `npm run hosted:hash-password -- <username>`: reads the password from standard input (never from an argument, never echoed), checks
// the length (12 to 128), and prints one `HOSTED_USERS` entry. Paste the entry into the host's variable; the password is not kept.
import { pathToFileURL } from 'node:url';
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH, USERNAME_PATTERN, formatUserEntry, hashPassword } from './gate/accounts.ts';

/** The entry for a user name and a password, or an error message (plain words, no password in it). */
export async function makeEntry(username: string | undefined, password: string): Promise<{ entry: string } | { error: string }> {
  const name = (username ?? '').toLowerCase();
  if (!USERNAME_PATTERN.test(name)) return { error: 'Give a user name of 3 to 32 characters (letters, digits and . _ -): npm run hosted:hash-password -- <username>' };
  if (password.length < MIN_PASSWORD_LENGTH) return { error: `The password must be at least ${MIN_PASSWORD_LENGTH} characters.` };
  if (password.length > MAX_PASSWORD_LENGTH) return { error: `The password must be at most ${MAX_PASSWORD_LENGTH} characters.` };
  return { entry: formatUserEntry(name, await hashPassword(password)) };
}

function readPassword(): Promise<string> {
  const input = process.stdin;
  return new Promise((resolve) => {
    if (input.isTTY) {
      // Typed at a terminal: no echo.
      process.stderr.write('Password (not shown): ');
      input.setRawMode(true);
      input.resume();
      input.setEncoding('utf8');
      let typed = '';
      input.on('data', (chunk: string) => {
        for (const ch of chunk) {
          if (ch === '\r' || ch === '\n' || ch === '\u0004') {
            input.setRawMode(false);
            input.pause();
            process.stderr.write('\n');
            return resolve(typed);
          }
          if (ch === '\u0003') process.exit(130);
          typed = ch === '\u007f' ? typed.slice(0, -1) : typed + ch;
        }
      });
      return;
    }
    let text = '';
    input.setEncoding('utf8');
    input.on('data', (c: string) => (text += c));
    input.on('end', () => resolve(text.replace(/\r?\n$/, '')));
  });
}

async function main(): Promise<number> {
  const result = await makeEntry(process.argv[2], await readPassword());
  if ('error' in result) {
    console.error(result.error);
    return 1;
  }
  console.log(result.entry);
  return 0;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then((code) => process.exit(code), () => {
    console.error('That did not work.');
    process.exit(1);
  });
}
