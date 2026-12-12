export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

import type { Clock } from '@intake/shared/ports/index';

/** A clock that moves forward by a fixed step on every read, so seeded records have distinct, ordered times. */
export class SteppedClock implements Clock {
  private ms: number;
  constructor(
    start = '2026-01-05T09:00:00.000Z',
    private readonly stepMs = 1000,
  ) {
    this.ms = Date.parse(start);
  }
  now(): string {
    const out = new Date(this.ms).toISOString();
    this.ms += this.stepMs;
    return out;
  }

  /** Moves the clock forward by whole days (a spread of dates for ageing views). Never backward. */
  jump(days: number): void {
    if (!(days >= 0)) throw new Error('The clock moves forward only.');
    this.ms += days * 86_400_000;
  }
}

/** How many days before "now" the local CLI starts dating the sample data, so it reads as recent. */
export const SEED_AGE_DAYS = 60;

/** The start for the stepped clock when the CLI loads sample data: `days` before `nowIso`. */
export function seedClockStart(nowIso: string, days = SEED_AGE_DAYS): string {
  return new Date(Date.parse(nowIso) - days * 86_400_000).toISOString();
}
