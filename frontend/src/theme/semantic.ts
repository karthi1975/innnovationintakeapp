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
  /** A choice that is on: a soft teal fill (with a mark, never colour alone). Dark text on it is at least 4.5:1. */
  chosen: '#E8F0F1',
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
 * The bar that marks a test version (D-95): the page's own tone, so it does not read as a band, with no line under it (the header's
 * red rule closes it). The words are small, muted and regular; links are the teal used everywhere else, underlined. No fill, no chip,
 * no yellow: the words, not loud colour, say it is a test version.
 */
export const banner = {
  surface: surface.page,
  text: text.muted,
  link: action.quiet,
} as const;
