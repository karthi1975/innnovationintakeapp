// A reader that never returns, for the document timeout test only. It stands in for a parser stuck in synchronous work.
import { readRequest } from './childIo.ts';

await readRequest();
for (;;) {
  /* never ends */
}
