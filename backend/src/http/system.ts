// System implementations of the Clock and IdGenerator ports, plus the metadata-only JSON logger.
import { monotonicFactory } from 'ulid';
import type { Clock, IdGenerator, MetadataEvent, MetadataLogger } from '@intake/shared/ports/index';

/** ISO now that never goes backwards within one instance. */
export class SystemClock implements Clock {
  private last = 0;
  now(): string {
    this.last = Math.max(this.last, Date.now());
    return new Date(this.last).toISOString();
  }
}

export class UlidGenerator implements IdGenerator {
  private readonly next = monotonicFactory();
  ulid(): string {
    return this.next();
  }
}

/** One JSON line per event. The event type has no free-text field, so nothing else can be written. */
export class ConsoleJsonLogger implements MetadataLogger {
  constructor(private readonly write: (line: string) => void = (line) => console.log(line)) {}
  private emit(level: 'info' | 'warn' | 'error', event: MetadataEvent): void {
    try {
      this.write(JSON.stringify({ level, ...event }));
    } catch {
      /* logging never throws */
    }
  }
  info(event: MetadataEvent): void {
    this.emit('info', event);
  }
  warn(event: MetadataEvent): void {
    this.emit('warn', event);
  }
  error(event: MetadataEvent): void {
    this.emit('error', event);
  }
}
