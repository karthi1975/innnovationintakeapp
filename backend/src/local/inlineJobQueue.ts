export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// `JobQueue` for the local run and the automated tests (ARCH ADR-6): runs the worker in this process, after
// the request that enqueued it has been answered. Delivery is once; the cloud queue is at least once.
import type { JobQueue } from '@intake/shared/ports/index';

type Message = { submissionId: string; jobId: string };

export class InlineJobQueue implements JobQueue {
  private handler: ((message: Message) => Promise<void>) | undefined;
  private readonly running = new Set<Promise<void>>();

  /** Set once the dependencies the worker needs exist (the queue is one of them). */
  attach(handler: (message: Message) => Promise<void>): void {
    this.handler = handler;
  }

  async enqueue(message: Message): Promise<void> {
    if (!this.handler) throw new Error('the job queue has no worker attached');
    const run = this.handler;
    const task: Promise<void> = new Promise<void>((resolve) => {
      // A macrotask: the HTTP response is written before the model is called.
      setImmediate(() => {
        run(message)
          .catch((error: unknown) => {
            // The worker records its own failures on the job; this is a last resort and logs the class only.
            console.error(JSON.stringify({ level: 'error', kind: 'aiWorker', errName: error instanceof Error ? error.name : 'Error' }));
          })
          .finally(resolve);
      });
    });
    this.running.add(task);
    void task.finally(() => this.running.delete(task));
  }

  /** Resolves when every job queued so far (and any queued while waiting) has finished. */
  async idle(): Promise<void> {
    while (this.running.size > 0) await Promise.all([...this.running]);
  }
}
