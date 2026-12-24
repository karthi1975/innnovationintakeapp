export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// T22 (D-95): the test-version bar is calm. No yellow, no stripes, no gradient, on the local bar and on the hosted one, and its words
// still say it is not the real app. Griffel's rules are read from the style sheets (jsdom paints nothing).
import { screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { rulesFor } from '../../test/cssOf.ts';
import { density } from '../../theme/density.ts';
import { banner, surface } from '../../theme/semantic.ts';
import { HostedBanner } from './hosted/HostedBanner.tsx';
import { useHostedSession } from './hosted/sessionStore.ts';
import { MockBanner } from './MockBanner.tsx';
import { usePersonaStore } from './personaStore.ts';

const lum = (hex: string): number => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
};
const ratio = (a: string, b: string): number => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

/** Every colour written in a rule, as #RRGGBB (three-digit hex and rgb() are widened). */
function coloursIn(css: string): string[] {
  const out: string[] = [];
  for (const m of css.matchAll(/#([0-9a-f]{6})\b/gi)) out.push(`#${m[1]!.toUpperCase()}`);
  for (const m of css.matchAll(/#([0-9a-f])([0-9a-f])([0-9a-f])\b/gi)) out.push(`#${m[1]}${m[1]}${m[2]}${m[2]}${m[3]}${m[3]}`.toUpperCase());
  for (const m of css.matchAll(/rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)/gi)) out.push(`#${[m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`.toUpperCase());
  return out;
}
/** Yellow and amber: hue 35 to 70 degrees, clearly coloured, not dark. */
function isYellow(hex: string): boolean {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return false;
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  const deg = (h * 60 + 360) % 360;
  return deg >= 35 && deg <= 70 && s > 0.35 && l > 0.3;
}

function everything(root: HTMLElement): Element[] {
  return [root, ...Array.from(root.querySelectorAll('*'))];
}
function expectCalm(region: HTMLElement): void {
  for (const el of everything(region)) {
    for (const rule of rulesFor(el)) {
      expect(rule.css, `${el.tagName} ${rule.selector}`).not.toMatch(/gradient|background-image|stripe/i);
      for (const c of coloursIn(rule.css)) expect(isYellow(c), `${c} in ${rule.selector}`).toBe(false);
    }
    expect(el.getAttribute('style') ?? '').not.toMatch(/gradient|background-image/i);
  }
}
const backgrounds = (el: Element): string[] => rulesFor(el).filter((r) => !/[:[]/.test(r.selector)).flatMap((r) => (r.css.match(/background-color:\s*[^;]+/g) ?? []).flatMap((s) => coloursIn(s)));

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  usePersonaStore.setState({ personaId: 'ana-shah' });
  useHostedSession.setState({ phase: 'signedIn', username: 'tester-one', expiredNotice: false } as never);
});

describe('the local test bar', () => {
  it('has no yellow, no stripes and no gradient, sits on the page tone with no line under it, and has no backing, box or chip', () => {
    renderWithProviders(<MockBanner />);
    const region = screen.getByRole('region', { name: 'Mock mode' });
    expectCalm(region);
    expect(banner.surface).toBe(surface.page);
    expect(backgrounds(region)).toEqual([banner.surface.toUpperCase()]);
    // Nothing inside has a fill: not the label, the sentence, the links or the Switch person button.
    for (const el of everything(region).slice(1)) expect(backgrounds(el), el.outerHTML.slice(0, 60)).toEqual([]);
    // No line under the bar (the header's red rule closes it), and no box or border anywhere in it.
    for (const el of everything(region)) for (const r of rulesFor(el).filter((x) => !/[:[]/.test(x.selector))) expect(coloursIn((r.css.match(/border-[\w-]*color:[^;]+/g) ?? []).join(';')), r.selector).toEqual([]);
    // The label is small semibold text with no letter spacing, not a chip.
    const label = within(region).getByText('MOCK MODE');
    const css = rulesFor(label).map((r) => r.css).join(';');
    expect(css).toMatch(/font-weight:\s*(600|var\(--fontWeightSemibold)/);
    expect(css).not.toMatch(/letter-spacing/);
    // Links are underlined, in the teal.
    for (const link of within(region).getAllByRole('link')) {
      expect(rulesFor(link).map((r) => r.css).join(';')).toMatch(/text-decoration-line:\s*underline/);
      expect(coloursIn(rulesFor(link).map((r) => r.css).join(';'))).toContain(banner.link.toUpperCase());
    }
  });

  it('keeps every word, the region name and no way to dismiss it', () => {
    renderWithProviders(<MockBanner />);
    const region = screen.getByRole('region', { name: 'Mock mode' });
    expect(within(region).getByText('MOCK MODE')).toBeVisible();
    expect(within(region).getByText('Simulated sign-in, directory and data. This computer only.')).toBeVisible();
    expect(within(region).getByRole('link', { name: 'Design gallery' })).toHaveAttribute('href', '/gallery');
    expect(within(region).getByText('Acting as Ana Shah (BA)')).toBeVisible();
    expect(within(region).getByRole('button', { name: 'Switch person' })).toBeVisible();
    expect(within(region).queryByRole('button', { name: /close|dismiss|hide/i })).toBeNull();
  });

  it('passes axe', async () => {
    const { container } = renderWithProviders(<MockBanner />);
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('the hosted test bar', () => {
  it('has no yellow, no stripes and no gradient, and no backing behind the sentences, and says the same words', () => {
    renderWithProviders(<HostedBanner />);
    const region = screen.getByRole('region', { name: 'Test site notice' });
    expectCalm(region);
    expect(backgrounds(region)).toEqual([banner.surface.toUpperCase()]);
    for (const el of everything(region).slice(1)) expect(backgrounds(el), el.outerHTML.slice(0, 60)).toEqual([]);
    for (const el of within(region).getAllByText(/Made-up data only|Acting as|Signed in as/)) expect(backgrounds(el)).toEqual([]);
    expect(within(region).getByText('TEST SITE')).toBeVisible();
    expect(within(region).getByText('Made-up data only. Do not enter real patient or personal information.')).toBeVisible();
    expect(within(region).getByText('Signed in as tester-one')).toBeVisible();
    expect(within(region).getByRole('button', { name: 'Sign out of the test site' })).toBeVisible();
    expect(within(region).queryByRole('button', { name: /close|dismiss|hide/i })).toBeNull();
  });

  it('passes axe', async () => {
    const { container } = renderWithProviders(<HostedBanner />);
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('the height of the bar', () => {
  it('is exactly density.size.banner, the value the window fill and the sticky offset count, with no extra added by the bar', () => {
    renderWithProviders(<MockBanner />);
    const region = screen.getByRole('region', { name: 'Mock mode' });
    const css = rulesFor(region).map((r) => r.css).join(';');
    expect(css).toContain(`min-height: ${density.size.banner}`);
    expect(css).not.toMatch(/min-height:\s*calc/);
  });

  it('is the same on the hosted bar, signed in, where the buttons are 24 high', () => {
    renderWithProviders(<HostedBanner />);
    const region = screen.getByRole('region', { name: 'Test site notice' });
    expect(rulesFor(region).map((r) => r.css).join(';')).toContain(`min-height: ${density.size.banner}`);
  });
});

describe('the colours of the bar', () => {
  it.each([
    ['text on the bar', banner.text, banner.surface],
    ['link on the bar', banner.link, banner.surface],
  ])('%s is at least 4.5:1', (_n, fg, bg) => {
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });
  it('none of the bar colours is yellow, and the bar has only these three tokens', () => {
    for (const c of [banner.surface, banner.text, banner.link]) expect(isYellow(c.toUpperCase()), c).toBe(false);
    expect(Object.keys(banner).sort()).toEqual(['link', 'surface', 'text']);
  });
});
