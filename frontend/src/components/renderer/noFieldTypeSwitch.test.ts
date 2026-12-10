// @vitest-environment node
// Stack convention: no `switch (field.type)` (and no per-type branching on a field type id) outside the registry.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FIELD_TYPES } from '@intake/shared/definitions/registries';
import { describe, expect, it } from 'vitest';

const SRC = fileURLToPath(new URL('../../', import.meta.url));

function walk(dir: string, found: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) walk(p, found);
    else if (/\.tsx?$/.test(entry.name)) found.push(p);
  }
  return found;
}

describe('no switch on a field type outside the registry', () => {
  it('finds none in the frontend source', () => {
    const offenders: string[] = [];
    const files = walk(SRC).filter((f) => !/\.test\.tsx?$/.test(f) && !/fixture\.ts$/.test(f) && !f.endsWith('fields/registry.ts'));
    expect(files.length).toBeGreaterThan(20);
    for (const f of files) {
      const text = readFileSync(f, 'utf8');
      if (/switch\s*\(\s*[\w.?]*\.type\s*\)/.test(text)) offenders.push(`${f}: switch on .type`);
      for (const t of FIELD_TYPES) {
        if (new RegExp(`(case\\s*'${t}'\\s*:|\\.type\\s*[!=]==?\\s*'${t}')`).test(text)) offenders.push(`${f}: branches on '${t}'`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
