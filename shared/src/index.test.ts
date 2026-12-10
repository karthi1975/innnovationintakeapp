import { describe, expect, it } from 'vitest';
import { WORKSPACE } from './index.ts';

describe('shared workspace', () => {
  it('loads under the Node 26 toolchain', () => {
    expect(WORKSPACE).toBe('shared');
    expect(process.versions.node.split('.')[0]).toBe('26');
  });
});
