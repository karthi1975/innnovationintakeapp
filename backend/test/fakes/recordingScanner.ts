// A `MalwareScanner` that only records what it was asked (tests only). It never reports a result, like a scanner that is down.
import type { MalwareScanner, ScanRef } from '@intake/shared/ports/attachments';

export class RecordingScanner implements MalwareScanner {
  readonly requests: ScanRef[] = [];
  /** Set to make `requestScan` fail, as an unreachable scanner would. */
  failWith: Error | undefined;

  async requestScan(ref: ScanRef): Promise<void> {
    this.requests.push(ref);
    if (this.failWith) throw this.failWith;
  }
}
