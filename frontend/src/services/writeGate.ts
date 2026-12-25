/**
 * writeGate: one place that knows whether the page in front of the person is in doubt about a write whose answer was lost. While it is, the
 * Axios client sends no other write ("Reload first."); a page that can read again (`ReadAgainProvider` with named queries) registers here, and
 * only a successful read ends the doubt. With no page registered nothing is held back.
 */
export interface WriteGate {
  inDoubt: () => boolean;
  lost: () => void;
}

let current: WriteGate | null = null;

export const currentWriteGate = (): WriteGate | null => current;

/** Registers the page's gate; the returned function takes it away again (and restores the one it replaced). */
export function installWriteGate(gate: WriteGate): () => void {
  const before = current;
  current = gate;
  return () => {
    if (current === gate) current = before;
  };
}

/** Thrown in place of a write when the browser is known to be offline. Nothing left the browser, and no doubt starts. */
export class WriteOffline extends Error {
  constructor() {
    super('You are offline, so nothing was sent.');
    this.name = 'WriteOffline';
  }
}

/** Thrown in place of a write that was not sent because the page is in doubt. Nothing left the browser. */
export class WriteBlocked extends Error {
  constructor() {
    super('Reload first.');
    this.name = 'WriteBlocked';
  }
}
