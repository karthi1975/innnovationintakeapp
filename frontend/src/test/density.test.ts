// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * D-55: one density scale. Production code takes sizes from `theme/density.ts` (or a Fluent token that is
 * on the same 4 px grid); it never writes a pixel length of its own, and never reaches for a type size
 * outside the scale (page title 20, labels 16 and 14, body 14, small 12; nothing below 12).
 */
const SRC = fileURLToPath(new URL('../', import.meta.url));

function walk(dir: string, found: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) walk(p, found);
    else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) && !/\.fixture\.tsx?$/.test(entry.name)) found.push(p);
  }
  return found;
}

/** The source with comments blanked, so a number in a comment is not read as a style value. */
function code(file: string): string[] {
  const source = readFileSync(file, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
  return source.split('\n');
}

const THEME = join(SRC, 'theme') + '/';
/** The scale itself and the brand colours may hold lengths (shadows). Everything else may not. */
const files = walk(SRC).filter((f) => !f.startsWith(THEME));

/** A non-zero pixel length: '720px', `12px`, calc(100vh - 104px). */
const RAW_PIXELS = /(?<![\w.$])[1-9]\d*(?:\.\d+)?px\b/;
/** Sizes outside the scale: 10 px, 24 px and larger display sizes. */
const OFF_SCALE_TYPE = /\b(?:fontSizeBase100|fontSizeBase600|fontSizeHero\d+|fontSizeBase700|lineHeightBase100|lineHeightBase600|lineHeightHero\d+)\b/;

describe('density scale (D-55)', () => {
  it('scans the whole production source', () => {
    expect(files.length).toBeGreaterThan(60);
  });

  it('writes no pixel length outside theme/density.ts (use density.size / density.width / density.gap)', () => {
    const offenders: string[] = [];
    for (const f of files) {
      code(f).forEach((line, i) => {
        if (RAW_PIXELS.test(line)) offenders.push(`${relative(SRC, f)}:${i + 1}: ${line.trim()}`);
      });
    }
    expect(offenders).toEqual([]);
  });

  it('uses no type size outside the scale (page title 20, labels 16 and 14, body 14, small 12)', () => {
    const offenders: string[] = [];
    for (const f of files) {
      code(f).forEach((line, i) => {
        if (OFF_SCALE_TYPE.test(line)) offenders.push(`${relative(SRC, f)}:${i + 1}: ${line.trim()}`);
      });
    }
    expect(offenders).toEqual([]);
  });

  it('keeps every control medium: no large button or input', () => {
    const offenders: string[] = [];
    for (const f of files) {
      code(f).forEach((line, i) => {
        if (/\bsize=["']large["']/.test(line)) offenders.push(`${relative(SRC, f)}:${i + 1}: ${line.trim()}`);
      });
    }
    expect(offenders).toEqual([]);
  });

  it('the sponsor field writes no pixel length at all, zero included', () => {
    const lines = code(join(SRC, 'components/fields/AppSponsorField.tsx'));
    const offenders = lines.flatMap((line, i) => (/(?<![\w.$])\d+(?:\.\d+)?px\b/.test(line) ? [`${i + 1}: ${line.trim()}`] : []));
    expect(offenders).toEqual([]);
  });
});
