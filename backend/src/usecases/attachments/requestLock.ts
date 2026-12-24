// One step at a time per request for the places that judge the file limits and then save (D-42): starting an upload and finishing one.
// Inside one process this makes "count the files, then save this one" a single step, so of several uploads racing for the last place
// exactly one wins. It does not reach across processes: a deployment with several servers would also need the check and the save in
// one conditional write (a per-request counter or slot items), which is a change to the stored data and is not built here.
// A step waits for the one before it for at most `maxWaitMs`; then it is refused with a plain "try again" and never runs later, so two
// steps are never running at once (the step already running is not interrupted; only the waiting ones give up).
import { DomainError } from '../../http/domainError.ts';

const DEFAULT_MAX_WAIT_MS = 10_000;
const tails = new Map<string, Promise<unknown>>();

export async function withRequestLock<T>(submissionId: string, step: () => Promise<T>, options: { maxWaitMs?: number } = {}): Promise<T> {
  const before = tails.get(submissionId) ?? Promise.resolve();
  let abandoned = false;
  let began = false;
  let giveUp: () => void = () => undefined;
  const gaveUp = new Promise<'gaveUp'>((resolve) => {
    giveUp = () => resolve('gaveUp');
  });
  // The next step in line waits for this one's place in the chain, whether it ran, gave up or failed.
  const begin = (): Promise<T> | undefined => {
    if (abandoned) return undefined;
    began = true;
    return step();
  };
  const run = before.then(begin, begin) as Promise<T>;
  const tail = run.catch(() => undefined);
  tails.set(submissionId, tail);
  const timer = setTimeout(giveUp, options.maxWaitMs ?? DEFAULT_MAX_WAIT_MS);
  try {
    // The wait is over when the step before ends (the step then starts at once) or when the limit passes, whichever is first.
    const started = new Promise<'started'>((resolve) => void before.then(() => resolve('started'), () => resolve('started')));
    // A step that has already begun is never refused: only one still waiting is.
    if ((await Promise.race([started, gaveUp])) === 'gaveUp' && !began) {
      abandoned = true;
      throw new DomainError('SERVICE_UNAVAILABLE', 'Other files for this request are being saved right now. Try again in a moment.');
    }
    clearTimeout(timer);
    return await run;
  } finally {
    clearTimeout(timer);
    // The place in the chain stays until the step before has ended: a waiter that gave up must not make the running step forgotten.
    void tail.then(() => {
      if (tails.get(submissionId) === tail) tails.delete(submissionId);
    });
  }
}
