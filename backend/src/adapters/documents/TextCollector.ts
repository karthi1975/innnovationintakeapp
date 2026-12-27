// Collects lines of text up to a character limit and remembers where reading stopped.
export class TextCollector {
  private readonly parts: string[] = [];
  private length = 0;
  private lastLocator = '';
  private cutLocator = '';
  private capNote = '';
  private charCut = false;
  truncated = false;
  readonly limit: number;

  // No parameter property: a reader worker loads this file with Node's own type stripping, which only erases types.
  constructor(limit: number) {
    this.limit = limit;
  }

  /** Adds one line (joined by newlines). Returns false once the limit is reached; a line that does not fit is cut. */
  add(line: string, locator: string): boolean {
    if (this.truncated) return false;
    const sep = this.parts.length > 0 ? 1 : 0;
    const room = this.limit - this.length - sep;
    if (line.length > room) {
      if (room > 0) {
        this.parts.push(line.slice(0, room));
        this.length += sep + room;
      }
      this.truncated = true;
      this.charCut = true;
      this.cutLocator = locator;
      return false;
    }
    this.parts.push(line);
    this.length += sep + line.length;
    this.lastLocator = locator;
    return true;
  }

  /** Marks the text as cut for a reason other than characters, in plain words (for example, "read the first 100 pages"). */
  markTruncated(note: string): void {
    this.truncated = true;
    this.capNote = this.capNote || note;
  }

  /** True when the characters ran out. */
  get full(): boolean {
    return this.charCut;
  }

  get text(): string {
    return this.parts.join('\n');
  }

  get locator(): string | undefined {
    if (!this.truncated) return undefined;
    if (!this.charCut) return this.capNote;
    const where = this.cutLocator || this.lastLocator;
    return `read the first ${this.limit} characters${where ? ` (${where})` : ''}`;
  }
}
