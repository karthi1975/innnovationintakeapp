// Answers with what the reader process can read, for the isolation test only.
import { readRequest, reply } from './childIo.ts';

await readRequest();
const tryRead = async (path: string): Promise<boolean> => {
  try {
    (await import('node:fs')).readFileSync(path);
    return true;
  } catch {
    return false;
  }
};
const root = new URL('../../../../', import.meta.url).pathname;
const text = JSON.stringify({
  ownCode: await tryRead(new URL('./readPlain.ts', import.meta.url).pathname),
    otherBackendFile: await tryRead(`${root}backend/src/local/hosted/config.ts`),
    rootFile: await tryRead(`${root}eslint.config.js`),
    etc: await tryRead('/etc/hosts'),
    package: await tryRead(`${root}package.json`),
  });
reply({ ok: true, text, chars: text.length, truncated: false, notes: [] });
