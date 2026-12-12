export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// The local SAMPLE virus check (ARCH-local-mock 2.2, ADR-L1). It is not a scanner: it reports `infected` for bytes that hold the
// standard antivirus test string, or for the next upload when "block next" is on, and `clean` otherwise. It sits behind the
// `MalwareScanner` port and reports through `applyScanResult`, the function the cloud scanner's Lambda will call, so the
// download gate and the deletion of infected bytes are the real ones. It never counts as malware scanning (D-43).
import type { AttachmentStore, BlobStore, MalwareScanner, ScanRef } from '@intake/shared/ports/attachments';
import { applyScanResult } from '../../usecases/attachments/scanResult.ts';

const FIRST_HALF = 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-';
const SECOND_HALF = 'STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';

/**
 * The standard antivirus test string, built here in memory from two halves. It is never written out whole in the repository
 * (security software may quarantine a file that holds it), and tests use this function to make it.
 */
export const buildSampleTestString = (): string => FIRST_HALF + SECOND_HALF;

/** What a tester can turn on. Plain fields: the local controls can replace the object with one whose fields read the switches. */
export interface SampleVirusCheckSwitches {
  /** The next upload is reported infected; the check then clears this itself. */
  blockNext: boolean;
  /** The check never answers, so the file stays "being checked". */
  notAnswering: boolean;
}

export interface SampleVirusCheckOptions {
  blobs: BlobStore;
  attachments: AttachmentStore;
  /** How long to wait before answering, read at each request (3000 normal, 60000 slow). Default 3000. */
  delayMs?: () => number;
  /** Sleeps for the given milliseconds. Default: a timer that does not keep the process alive. */
  wait?: (ms: number) => Promise<void>;
  switches?: SampleVirusCheckSwitches;
}

const timer = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    const t = setTimeout(resolve, ms);
    t.unref();
  });

export class SampleVirusCheck implements MalwareScanner {
  readonly switches: SampleVirusCheckSwitches;
  private readonly pending = new Set<Promise<void>>();
  private readonly marker = new TextEncoder().encode(buildSampleTestString());

  constructor(private readonly options: SampleVirusCheckOptions) {
    this.switches = options.switches ?? { blockNext: false, notAnswering: false };
  }

  async requestScan(ref: ScanRef): Promise<void> {
    // A scanner that is not answering takes the request and never replies; "block next" waits for an upload it can really block.
    if (this.switches.notAnswering) return;
    const block = this.switches.blockNext;
    if (block) this.switches.blockNext = false;
    const run = this.check(ref, block).catch(() => undefined);
    this.pending.add(run);
    void run.finally(() => this.pending.delete(run));
  }

  /** Resolves when every check that was requested has finished (tests, and a clean stop of the server). */
  async idle(): Promise<void> {
    while (this.pending.size > 0) await Promise.all([...this.pending]);
  }

  private async check(ref: ScanRef, block: boolean): Promise<void> {
    await (this.options.wait ?? timer)((this.options.delayMs ?? (() => 3000))());
    if (this.switches.notAnswering) return;
    const bytes = await this.options.blobs.read(ref.blobKey);
    // The bytes are gone (the file was removed while it waited): nothing to report.
    if (!bytes) return;
    const outcome = block || this.holdsTestString(bytes) ? 'infected' : 'clean';
    await applyScanResult({ attachments: this.options.attachments, blobs: this.options.blobs }, ref.submissionId, ref.attachmentId, outcome);
  }

  private holdsTestString(bytes: Uint8Array): boolean {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).includes(this.marker);
  }
}
