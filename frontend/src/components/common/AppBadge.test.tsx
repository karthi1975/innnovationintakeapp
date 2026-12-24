// T22 (D-95): a badge has one thin edge. Fluent's Badge draws its own ring inside the element (`::after`, colour inherited), and our tint
// also set a border on the element, so the two read as one heavy double line. The ring is switched off; the one edge is ours.
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { rulesFor } from '../../test/cssOf.ts';
import { statusTint } from '../../theme/colors.ts';
import { AppBadge, type AppBadgeVariant } from './AppBadge.tsx';

const rgb = (hex: string): string => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;
const VARIANTS: AppBadgeVariant[] = ['success', 'warning', 'danger', 'info', 'neutral'];

describe('AppBadge', () => {
  it.each(VARIANTS)('%s: one 1px edge on the element, and Fluent\'s inner ring is off', (variant) => {
    render(<AppBadge variant={variant}>Word</AppBadge>);
    const el = screen.getByText('Word');
    const own = rulesFor(el).filter((r) => !/::?after/.test(r.selector));
    for (const side of ['top', 'right', 'bottom', 'left']) {
      expect(own.some((r) => new RegExp(`border-${side}-width:\\s*(1px|var\\(--strokeWidthThin[^;]*\\))`).test(r.css)), side).toBe(true);
    }
    expect(own.some((r) => r.css.includes(rgb(statusTint[variant].border)))).toBe(true);
    const inner = rulesFor(el).filter((r) => /::?after/.test(r.selector));
    expect(inner.some((r) => /display:\s*none/.test(r.css))).toBe(true);
  });

  it('keeps its words, semibold text, and passes axe for every variant', async () => {
    const { container } = render(
      <div>
        {VARIANTS.map((v) => (
          <AppBadge key={v} variant={v}>{`Badge ${v}`}</AppBadge>
        ))}
      </div>,
    );
    for (const v of VARIANTS) {
      const el = screen.getByText(`Badge ${v}`);
      expect(rulesFor(el).some((r) => /font-weight:\s*(600|var\(--fontWeightSemibold[^;]*\))/.test(r.css))).toBe(true);
    }
    expect(await axe(container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
  });
});
