// The child process that reads one document. The server starts it with an empty environment and no handles but three pipes, gives it
// the bytes on standard input and reads one JSON answer from standard output. If the file is slow or needs a lot of memory, the server
// ends this process and nothing else is affected. It loads only the reader it needs. Loaded with Node's own type stripping (no `tsx`).
import { readRequest, reply } from './childIo.ts';
import { OutcomeError } from './OutcomeError.ts';

const req = await readRequest();
setTimeout(() => process.exit(3), req.deadlineMs).unref();
try {
  const ctx = { profile: req.profile as 'hecvat4' | 'generic', limitChars: req.limitChars };
  const bytes = new Uint8Array(req.bytes.buffer, req.bytes.byteOffset, req.bytes.byteLength);
  let result;
  if (req.kind === 'xlsx') result = await (await import('./readXlsx.ts')).readXlsx(bytes, ctx);
  else if (req.kind === 'pdf') result = await (await import('./readPdf.ts')).readPdf(bytes, ctx);
  else if (req.kind === 'docx') result = await (await import('./readDocx.ts')).readDocx(bytes, ctx);
  else result = await (await import('./readPlain.ts')).readPlain(bytes, ctx);
  reply(result);
} catch (err) {
  reply({ ok: false, outcome: err instanceof OutcomeError ? err.outcome : 'corrupt' });
}
