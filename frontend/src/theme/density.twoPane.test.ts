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
      // The banner's height is one value: the fill is built from the same one the bar uses.
      expect(v).toContain(density.size.banner);
      expect(v).toContain('var(--spacingVerticalL)');
    }
  });

  it('has one banner height, 28, used by the fill, the sticky offset and the bar', () => {
    expect(density.size.banner).toBe('28px');
    for (const v of density.fill) expect(v).not.toContain('24px');
    expect(density.stickyTop).toContain(density.size.banner);
    expect(density.stickyTop).not.toContain('24px');
  });
});
