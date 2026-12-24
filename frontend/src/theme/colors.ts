/**
 * Single source of truth for University of Utah Health brand colours.
 * Values follow the predecessor app (aws-ai-monitoring-app / InnovationIntake) theme.
 * Components should prefer Fluent `tokens.*`; use these only to pin an exact brand value.
 */
import type { BrandVariants } from '@fluentui/react-components';

export const brand = {
  red: '#BE0000',
  redDark: '#A00000',
  redDarker: '#890000',
  bodyText: '#1A1A1A',
  granitePeak: '#708E99',
  slateGray: '#5A6872',
  saltFlat: '#E2E6E6',
  background: '#F5F7F7',
  lakePowell: '#4F868E',
  mountainGreen: '#6CC24A',
  wasatchSunrise: '#FFB81D',
  white: '#FFFFFF',
  // The University font first, then the system font (D-94). No web font is shipped or loaded: where Sofia Pro is installed it is used.
  fontFamily: "'Sofia Pro', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
} as const;

/**
 * Status tints for badges and notices. Each pair is dark text on a light tint (at least 4.5:1)
 * so status never depends on the hue alone and stays readable (WCAG 2.1 AA).
 */
export const statusTint = {
  success: { background: '#E3F4DA', foreground: '#1E4A0F', border: '#3E7F22' },
  // White, not a yellow tint: yellow fill means "the requester wrote this" and nothing else. The amber edge and brown text carry the warning.
  warning: { background: '#FFFFFF', foreground: '#5C4000', border: '#B47B00' },
  danger: { background: '#F9DEDE', foreground: '#6F0000', border: '#890000' },
  info: { background: '#DDEBED', foreground: '#1F4A50', border: '#4F868E' },
  neutral: { background: '#E2E6E6', foreground: '#1A1A1A', border: '#5A6872' },
} as const;

/** Fluent brand ramp (10 darkest, 160 lightest, 80 is the primary). */
export const utahRedRamp: BrandVariants = {
  10: '#1F0000',
  20: '#3A0000',
  30: '#530000',
  40: '#6B0000',
  50: '#840000',
  60: '#9D0000',
  70: '#B30000',
  80: brand.red,
  90: '#C61F1F',
  100: '#CE4040',
  110: '#D76161',
  120: '#DE8080',
  130: '#E69E9E',
  140: '#EEBDBD',
  150: '#F6DBDB',
  160: '#FCF2F2',
};

export const shadow = {
  card: '0px 0px 0px 1px rgba(0, 0, 0, 0.06), 0px 1px 2px -1px rgba(0, 0, 0, 0.06), 0px 2px 4px 0px rgba(0, 0, 0, 0.04)',
  button: '0 2px 6px rgba(0, 0, 0, 0.15)',
  buttonHover: '0 4px 10px rgba(0, 0, 0, 0.2)',
} as const;
