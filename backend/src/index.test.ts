import { describe, expect, it } from 'vitest';
import { SHARED_WORKSPACE, WORKSPACE } from './index.ts';

describe('backend workspace', () => {
  it('resolves @intake/shared through the npm workspace link', () => {
    expect(WORKSPACE).toBe('backend');
    expect(SHARED_WORKSPACE).toBe('shared');
  });
});
