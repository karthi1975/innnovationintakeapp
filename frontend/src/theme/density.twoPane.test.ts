import { describe, expect, it } from 'vitest';
import { BREAKPOINT, density, media, mediaQuery } from './density';

describe('two-pane breakpoint (guided AI intake)', () => {
  it('needs 600 px of height as well as 1024 px of width', () => {
    expect(BREAKPOINT.paneHeight).toBe(600);
    expect(media.twoPane).toBe('@media (min-width: 1024px) and (min-height: 600px)');
  });

  it('gives matchMedia the same query without the at-rule', () => {
    expect(mediaQuery.twoPane).toBe('(min-width: 1024px) and (min-height: 600px)');
    expect(media.twoPane).toBe(`@media ${mediaQuery.twoPane}`);
  });

  it('fills the window under the header, the banner and the page padding, with vh before dvh', () => {
    const [fallback, preferred] = density.fill;
    expect(fallback).toMatch(/^calc\(100vh - /);
    expect(preferred).toMatch(/^calc\(100dvh - /);
    for (const v of density.fill) {
      expect(v).toContain('48px');
      expect(v).toContain('24px');
      expect(v).toContain('var(--spacingVerticalL)');
    }
  });
});
