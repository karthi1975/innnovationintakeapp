// @vitest-environment node
// M1: the times and curves are in one file and match the table of docs/design/MOTION-and-titles.md.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { css, curve, duration, lineTiming, reducedQuery, transition } from '../../theme/motion.ts';

const SRC = fileURLToPath(new URL('../../', import.meta.url));

describe('theme/motion: the table of the document', () => {
  it('has the time of every moment', () => {
    expect(duration).toMatchObject({
      travel: 240,
      row: 240,
      line: 200,
      keep: 180,
      fold: 160,
      foldClose: 120,
      note: 160,
      saved: 100,
      readingTotal: 5000,
      lines: 480,
      numbers: 120,
      titleBar: 120,
    });
    // Moment 3 is 200 in all: the bar fills, then the tick is drawn.
    expect(duration.fill + duration.tick).toBe(200);
  });
  it('leaving is never longer than coming in', () => {
    expect(duration.foldClose).toBeLessThan(duration.fold);
    expect(duration.lineClose).toBeLessThanOrEqual(duration.line);
    expect(duration.noteClose).toBeLessThan(duration.note);
  });
  it('gives each time again as a CSS string, from the same number', () => {
    for (const [k, v] of Object.entries(duration)) expect(css[k as keyof typeof css]).toBe(`${v}ms`);
  });
  it('has coming in slow at the end and leaving slow at the start', () => {
    expect(curve.enter).toMatch(/^cubic-bezier\(/);
    expect(curve.leave).toMatch(/^cubic-bezier\(/);
    expect(curve.enter).not.toBe(curve.leave);
    // Fluent's own: coming in is gentle at the start (a fold is not half open after one frame), leaving gentle at the end.
    expect(curve.enter).toBe('cubic-bezier(0.33, 0, 0.1, 1)');
    expect(curve.leave).toBe('cubic-bezier(0.8, 0, 0.78, 1)');
  });
  it("gives a Griffel transition of the moment's time, and none with reduced motion", () => {
    const t = transition('keep', ['borderTopColor', 'borderRightColor']) as Record<string, unknown>;
    expect(t).toMatchObject({ transitionProperty: 'border-top-color, border-right-color', transitionDuration: '180ms', transitionTimingFunction: curve.enter });
    expect(t[reducedQuery]).toEqual({ transitionProperty: 'none', transitionDuration: '0s' });
    expect((transition('saved', ['opacity']) as Record<string, unknown>).transitionDuration).toBe('100ms');
  });
  it.each(Array.from({ length: 12 }, (_, i) => i + 1))('draws %s lines in 480 ms in all, no more and no less', (n) => {
    const spans = Array.from({ length: n }, (_, i) => lineTiming(n, i));
    expect(Math.max(...spans.map((s) => s.delay + s.duration))).toBe(duration.lines);
    expect(Math.min(...spans.map((s) => s.delay))).toBe(0);
    for (let i = 1; i < n; i += 1) expect(spans[i]!.delay).toBeGreaterThanOrEqual(spans[i - 1]!.delay);
  });
});

function walk(dir: string, found: string[] = []): string[] {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, found);
    else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) found.push(p);
  }
  return found;
}

describe('one place for times and curves', () => {
  it('no part of the motion, progress or done-note code writes a time or a curve of its own', () => {
    const files = [...walk(join(SRC, 'components/motion')), ...walk(join(SRC, 'components/progress')), join(SRC, 'components/common/AppDoneNote.tsx')];
    expect(files.length).toBeGreaterThan(6);
    const offenders: string[] = [];
    for (const f of files) {
      const code = readFileSync(f, 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
      code.split('\n').forEach((line, i) => {
        if (/\b\d+(\.\d+)?m?s\b/.test(line.replace(/'[^']*'/g, (m) => (/\d+m?s/.test(m) ? m : ''))) && /ms\b|\ds\b/.test(line))
          offenders.push(`${f}:${i + 1}: ${line.trim()}`);
        if (/cubic-bezier|ease-in|ease-out|\bease\b|linear\(/.test(line)) offenders.push(`${f}:${i + 1}: ${line.trim()}`);
        if (/\bduration:\s*\d/.test(line) || /\bdelay:\s*\d/.test(line)) offenders.push(`${f}:${i + 1}: ${line.trim()}`);
      });
    }
    expect(offenders).toEqual([]);
  });
});
