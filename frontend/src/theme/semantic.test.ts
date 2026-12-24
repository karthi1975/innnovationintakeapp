import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { STATE_WORDS } from '../components/doors/doorWords.ts';
import { brand, statusTint } from './colors.ts';
import { action, ai, border, danger, evidence, surface, text } from './semantic.ts';
import { utahHealthTheme } from './utahHealthTheme.ts';

const lum = (hex: string): number => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
};
const ratio = (a: string, b: string): number => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

describe('theme/semantic: colours named by what they mean', () => {
  it('names the values the design uses, and points at colors.ts where the value already exists', () => {
    expect(surface.page).toBe(brand.background);
    expect(surface.card).toBe('#FFFFFF');
    expect(surface.chosen).toBe('#E8F0F1');
    expect(ratio(text.primary, surface.chosen)).toBeGreaterThanOrEqual(4.5);
    expect(text.primary).toBe(brand.bodyText);
    expect(text.muted).toBe(brand.slateGray);
    expect(border.quiet).toBe(brand.saltFlat);
    expect(action.main).toBe(brand.red);
    expect(action.quiet).toBe('#1F4A50');
    expect(action.quietHover).toBe('#16363A');
    expect(danger).toBe(brand.redDarker);
    expect(evidence.mark).toBe('#FFE9A8');
    expect(evidence.line).toBe('#1A1A1A');
    expect(ai.edge).toBe(brand.slateGray);
    expect(ai.surface).toBe('#EEF1F2');
    expect(text.ai).toBe('#3B4650');
  });

  it.each([
    ['body text on the page', text.primary, surface.page],
    ['body text on a card', text.primary, surface.card],
    ['muted text on the page', text.muted, surface.page],
    ['muted text on a card', text.muted, surface.card],
    ['teal link on a card', action.quiet, surface.card],
    ['teal link on the page', action.quiet, surface.page],
    ['teal link on hover', action.quietHover, surface.card],
    ['danger text on a card', danger, surface.card],
    ['text on the requester\'s marked words', text.primary, evidence.mark],
    ['AI text on the AI surface', text.ai, ai.surface],
    ['muted text on the AI surface', text.muted, ai.surface],
    ['white on the main (red) button', '#FFFFFF', action.main],
  ])('text pair at least 4.5:1: %s', (_n, fg, bg) => {
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });

  it.each([
    ['the AI edge on a card', ai.edge, surface.card],
    ['the AI edge on the page', ai.edge, surface.page],
    ['the danger outline on a card', danger, surface.card],
    ['the teal edge on a card', action.quiet, surface.card],
    ['the evidence line on a card', evidence.line, surface.card],
  ])('an edge that carries meaning is at least 3:1: %s', (_n, edge, bg) => {
    expect(ratio(edge, bg)).toBeGreaterThanOrEqual(3);
  });

  it('every status badge pair (text on its tint) is at least 4.5:1, and its edge at least 3:1 on a card', () => {
    for (const [name, t] of Object.entries(statusTint)) {
      expect(ratio(t.foreground, t.background), `${name} text`).toBeGreaterThanOrEqual(4.5);
      expect(ratio(t.border, surface.card), `${name} edge`).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('one meaning for yellow', () => {
  const isYellowish = (hex: string): boolean => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
    return r > 200 && g > 190 && b < 215 && r - b > 25;
  };
  it('no status tint has a yellow fill: yellow is only for the requester\'s words', () => {
    for (const [name, t] of Object.entries(statusTint)) expect(isYellowish(t.background), `${name} fill ${t.background}`).toBe(false);
    expect(isYellowish(evidence.mark)).toBe(true);
    expect(statusTint.warning.background).toBe('#FFFFFF');
    expect(statusTint.warning.border).toBe('#B47B00');
    expect(statusTint.warning.foreground).toBe('#5C4000');
  });
  it('"Not started" is neutral grey, not a warning', () => {
    expect(STATE_WORDS.notStarted.variant).toBe('neutral');
    expect(STATE_WORDS.notStarted.label).toBe('Not started');
  });
});

describe('links', () => {
  it('the light theme\'s links are dark teal at rest, on hover, pressed and selected; none is red', () => {
    expect(utahHealthTheme.colorBrandForegroundLink).toBe(action.quiet);
    expect(utahHealthTheme.colorBrandForegroundLinkHover).toBe(action.quietHover);
    expect(utahHealthTheme.colorBrandForegroundLinkPressed).toBe(action.quietHover);
    expect(utahHealthTheme.colorBrandForegroundLinkSelected).toBe(action.quiet);
  });
});

describe('the font (D-94: the University font stays)', () => {
  const list = brand.fontFamily;
  it('starts with Sofia Pro, then the system font, and Century Gothic is gone', () => {
    expect(list.startsWith("'Sofia Pro', ")).toBe(true);
    expect(list).toContain('-apple-system');
    expect(list).toContain("'Segoe UI'");
    expect(list).not.toMatch(/century gothic/i);
    expect(utahHealthTheme.fontFamilyBase).toBe(list);
  });
  it('ships and loads no web font: no @font-face, no font link, no font file in the sources', () => {
    // vitest runs from the frontend folder (or the repository root through the workspace).
    const file = [resolve(process.cwd(), 'index.html'), resolve(process.cwd(), 'frontend/index.html')].find((p) => existsSync(p));
    const html = readFileSync(file as string, 'utf8');
    expect(html).not.toMatch(/@font-face|fonts\.(googleapis|gstatic)|rel=["']preload["'][^>]*font|\.woff/i);
  });
});
