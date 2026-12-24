/**
 * Colours named by what they mean, not by what they look like (ARCH-evidence-desk ADR-E1). A name whose value already
 * exists in `colors.ts` points at it, so no value is written twice. This file says what each colour MEANS; where a colour is
 * used stays with the part that uses it. Contrast of every pair in use is tested in `semantic.test.ts`.
 *
 * Red (`action.main`) is only for the brand rule, the logo, the current place and the one main button. Links and quiet
 * buttons are dark teal. Danger is an outlined dark red. Yellow (`evidence.mark`) is only for the requester's own words.
 */
import { brand } from './colors.ts';

export const surface = {
  page: brand.background,
  card: brand.white,
} as const;

export const text = {
  primary: brand.bodyText,
  muted: brand.slateGray,
  /** Unchecked AI text: a shade darker than muted, so it reads as words and not as a caption. */
  ai: '#3B4650',
} as const;

export const border = {
  quiet: brand.saltFlat,
} as const;

export const action = {
  /** The brand red: the one main button, and "you are here". Never a link. */
  main: brand.red,
  /** Links and quiet buttons. */
  quiet: '#1F4A50',
  quietHover: '#16363A',
} as const;

/** A destructive action: dark red on white, outlined, always worded. */
export const danger = brand.redDarker;

/** The requester's words, marked where a claim comes from. The only yellow in the app. */
export const evidence = {
  mark: '#FFE9A8',
  line: '#1A1A1A',
} as const;

/** Unchecked AI text: a dotted edge in muted slate on a pale cool grey. */
export const ai = {
  edge: brand.slateGray,
  surface: '#EEF1F2',
} as const;

/**
 * The bar that marks a test version (D-95): a quiet cool grey with one thin line under it, the words in the usual dark text, links
 * in the teal used everywhere else, and a small dark chip that says what it is. No yellow, no stripes: the words carry the warning.
 */
export const banner = {
  surface: border.quiet,
  line: brand.granitePeak,
  text: text.primary,
  link: action.quiet,
  chip: { surface: brand.bodyText, text: brand.white },
} as const;
