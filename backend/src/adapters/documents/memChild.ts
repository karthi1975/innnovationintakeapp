// A reader that takes memory without end, in steps, for the memory test only: the server must end it and go on.
import { readRequest } from './childIo.ts';

await readRequest();
const kept: Buffer[] = [];
for (;;) {
  const b = Buffer.alloc(8 * 1024 * 1024, 1);
  kept.push(b);
  await new Promise((r) => setTimeout(r, 1));
}
