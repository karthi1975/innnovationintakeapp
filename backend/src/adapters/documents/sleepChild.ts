// A reader that takes as many milliseconds as it was given bytes, then answers. For the document queue tests only.
import { readRequest, reply } from './childIo.ts';

const { bytes } = await readRequest();
setTimeout(() => reply({ ok: true, text: 'done', chars: 4, truncated: false, notes: [] }), bytes.length);
