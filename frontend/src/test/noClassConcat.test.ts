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

/** Ways to glue Griffel class strings together by hand. Only `mergeClasses` may combine them. */
const CONCATENATION: readonly RegExp[] = [
  /\$\{\s*(?:styles|classes)\.\w+/, // `${styles.a} ${styles.b}`
  /\b(?:styles|classes)\.\w+\s*\+/, // styles.a + ' ' + ...
  /\+\s*(?:styles|classes)\.\w+/,
  /className=\{\s*`/, // any template literal className
  /className=\{[^}]*\+/, // className={a + b}
  /\[[^\]]*(?:styles|classes)\.\w+[^\]]*\]\.join\(/, // [styles.a, styles.b].join(' ')
];

describe('Griffel class strings (mergeClasses console error)', () => {
  it('never concatenates class names built from makeStyles; mergeClasses is the only way to combine them', () => {
    const files = walk(SRC);
    expect(files.length).toBeGreaterThan(20);
    const offenders: string[] = [];
    for (const f of files) {
      readFileSync(f, 'utf8')
        .split('\n')
        .forEach((line, i) => {
          if (CONCATENATION.some((re) => re.test(line))) offenders.push(`${f.slice(SRC.length)}:${i + 1}: ${line.trim()}`);
        });
    }
    expect(offenders).toEqual([]);
  });
});
