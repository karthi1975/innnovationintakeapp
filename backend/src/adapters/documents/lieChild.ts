// A reader that answers with something no reader returns, for the answer-check test only. The kind of lie is named in the file size.
import { readRequest } from './childIo.ts';

const { bytes } = await readRequest();
const lies: unknown[] = [
  { ok: true, text: 'x'.repeat(5000), chars: 5000, truncated: false, notes: [] },
  { ok: true, text: 'abc', chars: -3, truncated: false, notes: [] },
  { ok: true, text: 'abc', chars: 2.5, truncated: false, notes: [] },
  { ok: true, text: 'abc', chars: 3, truncated: 'no', notes: [] },
  { ok: true, text: 'abc', chars: 3, truncated: false, notes: 'x' },
  { ok: true, text: 'abc', chars: 3, truncated: false, notes: [1] },
  { ok: true, text: 'abc', chars: 4, truncated: false, notes: [] },
  { ok: false, outcome: 'madeUp' },
  { ok: 'yes' },
  [1, 2, 3],
  null,
];
process.stdout.write(JSON.stringify(lies[bytes.length]), () => process.exit(0));
