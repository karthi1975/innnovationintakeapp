import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

export const WIDTHS = [
  { name: '390', width: 390, height: 844 },
  { name: '768', width: 768, height: 1024 },
  { name: '1440', width: 1440, height: 900 },
] as const;

export interface Measurement {
  /** Nodes that fail the colour contrast rule. */
  contrast: number;
  /** Nodes that fail any other axe rule (WCAG 2.0 and 2.1, levels A and AA). */
  otherAxe: number;
  /** Nodes axe could not decide on contrast (text over an image or a gradient); for the report only, never enforced. */
  contrastUnsure: number;
  /** The other rules by id with their node counts, for the report only. */
  otherRules: Record<string, number>;
  /** Pixels the page is wider than the window; 0 means no sideways scroll. */
  sidewaysPx: number;
  /** Visible links and buttons. */
  links: number;
  buttons: number;
}

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

/** Runs axe on the page as it is now. The same function checks the real screens and the red-on-red self-test. */
export async function axeCounts(page: Page): Promise<Pick<Measurement, 'contrast' | 'contrastUnsure' | 'otherAxe' | 'otherRules'>> {
  const result = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  let contrast = 0;
  let otherAxe = 0;
  const otherRules: Record<string, number> = {};
  for (const v of result.violations) {
    if (v.id === 'color-contrast') contrast += v.nodes.length;
    else {
      otherAxe += v.nodes.length;
      otherRules[v.id] = v.nodes.length;
    }
  }
  const contrastUnsure = result.incomplete.filter((v) => v.id === 'color-contrast').reduce((n, v) => n + v.nodes.length, 0);
  return { contrast, contrastUnsure, otherAxe, otherRules };
}

export async function measure(page: Page): Promise<Measurement> {
  const axe = await axeCounts(page);
  const dom = await page.evaluate(() => {
    const visible = (el: Element): boolean => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
    };
    const doc = document.documentElement;
    return {
      sidewaysPx: Math.max(0, doc.scrollWidth - doc.clientWidth, document.body.scrollWidth - doc.clientWidth),
      links: [...document.querySelectorAll('a[href]')].filter(visible).length,
      buttons: [...document.querySelectorAll('button, [role="button"]')].filter(visible).length,
    };
  });
  return { ...axe, ...dom };
}
