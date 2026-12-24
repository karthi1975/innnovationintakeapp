// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC = fileURLToPath(new URL('../', import.meta.url));

function walk(dir: string, found: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) walk(p, found);
    else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) found.push(p);
  }
  return found;
}

/**
 * F1: an open Fluent `Dialog` keeps a focus trap even when hidden, which takes the cursor from the sign-in page once the
 * session has ended. Every dialog goes through `AppDialog`, which closes for real then. Modal surfaces of the same kind
 * (a drawer that traps focus) are refused too.
 */
describe('modal surfaces', () => {
  it('only AppDialog.tsx imports Fluent\'s Dialog or a modal drawer', () => {
    const offenders: string[] = [];
    for (const f of walk(SRC)) {
      if (f.endsWith('components/common/AppDialog.tsx')) continue;
      const text = readFileSync(f, 'utf8');
      for (const m of text.matchAll(/import\s*\{([^}]*)\}\s*from\s*'@fluentui\/react-components'/g)) {
        const names = (m[1] ?? '').split(',').map((n) => n.trim().split(/\s+as\s+/)[0]);
        if (names.some((n) => n === 'Dialog' || n === 'OverlayDrawer' || n === 'Drawer')) offenders.push(f.slice(SRC.length));
      }
    }
    expect(offenders).toEqual([]);
  });
});
