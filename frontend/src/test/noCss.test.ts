// @vitest-environment node
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const FRONTEND = fileURLToPath(new URL('../../', import.meta.url));

function walk(dir: string, found: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist') continue;
    const p = join(dir, entry.name);
    if (entry.isDirectory()) walk(p, found);
    else found.push(p);
  }
  return found;
}

describe('styling rule', () => {
  it('has no .css, .scss or .sass files under frontend (Griffel only)', () => {
    const files = walk(FRONTEND);
    expect(files.length).toBeGreaterThan(10);
    expect(files.filter((f) => /\.(css|scss|sass|less)$/i.test(f))).toEqual([]);
  });
});
