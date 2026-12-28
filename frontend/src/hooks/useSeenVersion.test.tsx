import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { recordBarAssign, recordOwnMove, resetSteps } from './stepRecord.ts';
import { useSeenVersion } from './useSeenVersion.ts';

beforeEach(resetSteps);

describe('the version this page has seen', () => {
  it('is the one the page opened with, even when a newer read arrives under the person', () => {
    const { result, rerender } = renderHook(({ v }) => useSeenVersion(v, 'r1'), { initialProps: { v: 6 as number | undefined } });
    expect(result.current.get()).toBe(6);
    rerender({ v: 7 }); // a colleague saved; a read (focus, reconnect, a list) brought it
    expect(result.current.get()).toBe(6);
  });
  it('waits for the first read', () => {
    const { result, rerender } = renderHook(({ v }) => useSeenVersion(v, 'r1'), { initialProps: { v: undefined as number | undefined } });
    rerender({ v: 4 });
    expect(result.current.get()).toBe(4);
  });
  it('follows the person own write, and the version of a deliberate read (Reload)', () => {
    const { result } = renderHook(() => useSeenVersion(6, 'r1'));
    result.current.own(8);
    expect(result.current.get()).toBe(8);
    result.current.own(11);
    expect(result.current.get()).toBe(11);
  });
  it('follows the bar assign only when it is exactly one further, and only once', () => {
    const { result } = renderHook(() => useSeenVersion(6, 'r1'));
    recordBarAssign('r1', 7);
    expect(result.current.get()).toBe(7);
    recordBarAssign('r1', 9); // a colleague also saved between
    expect(result.current.get()).toBe(7);
    expect(result.current.get()).toBe(7);
  });
  it('keeps each scope apart (the request and one domain review)', () => {
    const { result } = renderHook(() => useSeenVersion(3, 'r1', 'review:security'));
    recordBarAssign('r1', 4);
    expect(result.current.get()).toBe(3);
    recordBarAssign('r1', 4, 'review:security');
    expect(result.current.get()).toBe(4);
  });
  it('follows an own door save only when it took the review (not mine to mine, one further, from the version seen)', () => {
    const { result } = renderHook(() => useSeenVersion(6, 'r1', 'review:security'));
    recordOwnMove('r1', { kind: 'door', prev: { version: 6, mine: false }, next: { version: 7, mine: true } }, 'review:security');
    recordOwnMove('r1', { kind: 'door', prev: { version: 7, mine: true }, next: { version: 7, mine: true } }, 'review:security'); // the second moves nothing
    expect(result.current.get()).toBe(7);
  });
  it('does not follow a move that holds a colleague change: not from the version seen, not taken by me, or more than one further', () => {
    const { result } = renderHook(() => useSeenVersion(6, 'r1', 'review:security'));
    recordOwnMove('r1', { kind: 'door', prev: { version: 7, mine: false }, next: { version: 8, mine: true } }, 'review:security'); // the page was already behind
    recordOwnMove('r1', { kind: 'door', prev: { version: 6, mine: false }, next: { version: 7, mine: false } }, 'review:security'); // a colleague took it
    recordOwnMove('r1', { kind: 'exact', version: 8 }, 'review:security'); // two further
    expect(result.current.get()).toBe(6);
  });
  it('several own writes add up, in order', () => {
    const { result } = renderHook(() => useSeenVersion(6, 'r1', 'review:security'));
    recordOwnMove('r1', { kind: 'door', prev: { version: 6, mine: false }, next: { version: 7, mine: true } }, 'review:security');
    recordOwnMove('r1', { kind: 'exact', version: 8 }, 'review:security'); // a score decision
    expect(result.current.get()).toBe(8);
  });
  it('notes from before the first read, or from a page that went away, never count; seen never goes backwards', () => {
    recordOwnMove('r1', { kind: 'exact', version: 9 }, 'review:security');
    recordBarAssign('r1', 9, 'review:security');
    const first = renderHook(() => useSeenVersion(8, 'r1', 'review:security'));
    expect(first.result.current.get()).toBe(8);
    recordOwnMove('r1', { kind: 'exact', version: 9 }, 'review:security');
    first.unmount();
    const again = renderHook(() => useSeenVersion(8, 'r1', 'review:security'));
    expect(again.result.current.get()).toBe(8);
    again.result.current.own(11);
    again.result.current.own(9);
    expect(again.result.current.get()).toBe(11);
  });
});
