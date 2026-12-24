import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { brand } from '../../theme/colors.ts';
import { rulesFor } from '../../test/cssOf.ts';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { AppButton, type AppButtonVariant } from './AppButton.tsx';

const VARIANTS: AppButtonVariant[] = ['primary', 'secondary', 'danger', 'dangerQuiet', 'ghost'];

const channel = (v: number) => {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const luminance = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return 0.2126 * channel(n >> 16) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};
const hexOf = (css: string, prop: string): string | undefined => {
  const m = new RegExp(`(?:^|;\\s*)${prop}:\\s*(#[0-9a-fA-F]{6}|rgb\\([^)]*\\))`, 'i').exec(css);
  if (!m) return undefined;
  const v = m[1]!;
  if (v.startsWith('#')) return v;
  const [r, g, b] = v.match(/\d+/g)!.map(Number);
  return `#${[r, g, b].map((x) => x!.toString(16).padStart(2, '0')).join('')}`;
};

describe('AppButton unavailable look (disabledFocusable)', () => {
  for (const variant of VARIANTS) {
    it(`${variant}: still focusable with aria-disabled, and styled as unavailable in every state`, () => {
      renderWithProviders(
        <AppButton variant={variant} disabledFocusable>
          Check and send
        </AppButton>,
      );
      const button = screen.getByRole('button', { name: 'Check and send' });
      expect(button).toHaveAttribute('aria-disabled', 'true');
      expect(button).not.toBeDisabled();
      button.focus();
      expect(button).toHaveFocus();

      const unavailable = rulesFor(button).filter((r) => /aria-disabled/.test(r.selector));
      const plain = unavailable.filter((r) => !/:hover|:active/.test(r.selector));
      const css = plain.map((r) => r.css).join(';');
      // not colour alone: a not-allowed cursor and a quiet solid edge (nothing is dashed: dotted is for unchecked AI text)
      expect(css).toMatch(/cursor:\s*not-allowed/);
      expect(css).toMatch(/border-top-style:\s*solid/);
      expect(css).not.toMatch(/dashed|dotted/);
      // text contrast at least 4.5:1 against its own background (WCAG 2.1 AA 1.4.3)
      const fg = hexOf(css, 'color');
      const bg = hexOf(css, 'background-color');
      expect(fg, 'text colour').toBeDefined();
      expect(contrast(fg!, bg ?? brand.white)).toBeGreaterThanOrEqual(4.5);
      // hover and press keep the unavailable look (they must not turn the button red again)
      for (const state of [':hover', ':active']) {
        const rule = unavailable.find((r) => r.selector.includes(state));
        expect(rule, `${variant} ${state}`).toBeDefined();
        expect(rule!.css).not.toMatch(new RegExp(brand.red, 'i'));
      }
    });
  }

  it('a real disabled button gets the same look', () => {
    renderWithProviders(
      <AppButton variant="primary" disabled>
        Save
      </AppButton>,
    );
    const button = screen.getByRole('button', { name: 'Save' });
    expect(rulesFor(button).some((r) => /:disabled/.test(r.selector) && /cursor:\s*not-allowed/.test(r.css))).toBe(true);
  });

  it('an unavailable button passes axe', async () => {
    const { container } = renderWithProviders(<AppButton variant="primary" disabledFocusable>Go</AppButton>);
    expect(await axe(container)).toHaveNoViolations();
  });
});
