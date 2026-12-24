// N6: the per-request step waits only so long, says "try again" plainly, and never lets two steps run at the same time.
import { describe, expect, it } from 'vitest';
import { DomainError } from '../../http/domainError.ts';
import { withRequestLock } from './requestLock.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('withRequestLock', () => {
  it('runs steps for one request one at a time, in order, and steps for other requests meanwhile', async () => {
    const log: string[] = [];
    const step = (name: string, ms: number) => async () => {
      log.push(`start ${name}`);
      await sleep(ms);
      log.push(`end ${name}`);
    };
    await Promise.all([withRequestLock('A', step('a1', 40)), withRequestLock('A', step('a2', 10)), withRequestLock('B', step('b1', 10))]);
    expect(log.indexOf('end a1')).toBeLessThan(log.indexOf('start a2'));
    expect(log.indexOf('end b1')).toBeLessThan(log.indexOf('end a1'));
  });

  it('a step that waits past the limit is refused with a plain try-again error, never runs later, and never overlaps the running one', async () => {
    let active = 0;
    let peak = 0;
    let ranLate = false;
    const hold = withRequestLock('A', async () => {
      active += 1;
      peak = Math.max(peak, active);
      await sleep(300);
      active -= 1;
    });
    await sleep(10);
    const late = withRequestLock('A', async () => {
      ranLate = true;
    }, { maxWaitMs: 50 });
    await expect(late).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
    await expect(late).rejects.toBeInstanceOf(DomainError);
    await expect(late).rejects.toThrow(/try again/i);
    await hold;
    await sleep(30);
    expect(ranLate).toBe(false);
    expect(peak).toBe(1);
    // The lock is free again for the next caller.
    expect(await withRequestLock('A', async () => 'next')).toBe('next');
  });

  it('a step that throws does not block the ones behind it', async () => {
    const bad = withRequestLock('A', async () => {
      throw new Error('boom');
    });
    await expect(bad).rejects.toThrow('boom');
    expect(await withRequestLock('A', async () => 'ok')).toBe('ok');
  });

  it('after the last waiter gives up, the running step still holds its place: the next caller does not run beside it (P2)', async () => {
    let active = 0;
    let peak = 0;
    const run = (ms: number) => async () => {
      active += 1;
      peak = Math.max(peak, active);
      await sleep(ms);
      active -= 1;
    };
    const first = withRequestLock('P', run(300));
    await sleep(10);
    await expect(withRequestLock('P', run(10), { maxWaitMs: 40 })).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
    // The only waiter is gone; the first step is still running. A new caller must wait for it.
    const third = withRequestLock('P', run(10), { maxWaitMs: 2000 });
    await Promise.all([first, third]);
    expect(peak).toBe(1);
  });
});
