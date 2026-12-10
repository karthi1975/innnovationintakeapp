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
}
