// The small wire format between the server and a reader child process: the server writes one JSON line (what to read and the limits) and
// then the file's bytes to the child's standard input; the child writes one JSON result to its standard output. Nothing else is shared.
// Loaded by the child with Node's own type stripping, so this file holds no TypeScript-only syntax.
export interface ChildRequest {
  kind: string;
  profile: string;
  limitChars: number;
  /** The child ends itself after this long, whatever the server does (a stray child cannot outlive its job for long). */
  deadlineMs: number;
  bytes: Buffer;
}

/** Reads the whole request from standard input. */
export async function readRequest(): Promise<ChildRequest> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  const all = Buffer.concat(chunks);
  const nl = all.indexOf(10);
  const head = JSON.parse(all.subarray(0, nl).toString('utf8')) as Omit<ChildRequest, 'bytes'>;
  return { ...head, bytes: all.subarray(nl + 1) };
}

/** Writes the answer and ends the process. */
export function reply(result: unknown): void {
  process.stdout.write(JSON.stringify(result), () => process.exit(0));
}
