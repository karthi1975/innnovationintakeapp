// Fixed and sequenced fakes for the Clock, IdGenerator and MetadataLogger ports (tests only).
import type { AuthContext, AuthRequest, Authenticator, IdGenerator, MetadataEvent, MetadataLogger } from '@intake/shared/ports/index';

export { SteppedClock } from '../../src/local/seed/steppedClock.ts';

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export class SequenceIds implements IdGenerator {
  private n = 0;
  constructor(private readonly prefix = 'T') {}
  ulid(): string {
    this.n += 1;
    let rest = this.n;
    let tail = '';
    for (let i = 0; i < 10; i += 1) {
      tail = ALPHABET[rest % 32] + tail;
      rest = Math.floor(rest / 32);
    }
    return `${this.prefix.padEnd(16, '0').slice(0, 16)}${tail}`;
  }
}

export class SpyLogger implements MetadataLogger {
  readonly events: { level: 'info' | 'warn' | 'error'; event: MetadataEvent }[] = [];
  info(event: MetadataEvent): void {
    this.events.push({ level: 'info', event });
  }
  warn(event: MetadataEvent): void {
    this.events.push({ level: 'warn', event });
  }
  error(event: MetadataEvent): void {
    this.events.push({ level: 'error', event });
  }
}

/** Maps a header value to a fixed caller; anything else is unauthenticated. */
export class HeaderAuthenticator implements Authenticator {
  constructor(
    private readonly people: Readonly<Record<string, AuthContext>>,
    private readonly header = 'x-test-user',
  ) {}
  async authenticate(request: AuthRequest): Promise<AuthContext | null> {
    const key = request.headers[this.header];
    return key !== undefined ? (this.people[key] ?? null) : null;
  }
}
