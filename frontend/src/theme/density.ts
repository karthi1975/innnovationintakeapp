/**
 * The one density scale (Director decision D-55: compact, concise, clear). Every size, gap and type
 * style in the app comes from here or from a Fluent token that is already on the same 4 px grid, so a
 * screen can be made denser or looser in one place. `src/test/density.test.ts` fails the build when
 * production code writes a pixel value of its own or reaches for a type size outside this scale.
 *
 * Scale (4 px grid):
 *   gaps       4 (tight) · 8 (inline) · 12 (between fields) · 16 (between sections) · 24 (page)
 *   card pad   12 vertical, 16 horizontal
 *   controls   32 high (medium, never large); pointer target at least 24 x 24
 *   chrome     header 48, mock banner 28, list row 44
 *   type       page title 20 semibold · question label 16 semibold (one question on the screen) or
 *              14 semibold (many questions on the screen) · body 14 · small 12 (nothing below 12)
 */
import { tokens, type GriffelStyle } from '@fluentui/react-components';

export const GRID = 4;

/** `n` grid units as CSS: u(8) is 32px. The only place a bare pixel number is turned into a length. */
const u = (units: number): string => `${units * GRID}px`;

/** The breakpoints, in CSS pixels. Narrow is a phone or a very small window; wide fits two columns. */
/** `workspace` and `threePanes`: the request type editor has two panes from 900 and three from 1200 (its brief, 2026-12-26). */
export const BREAKPOINT = { narrow: 720, workspace: 900, wide: 1024, threePanes: 1200, paneHeight: 600, deskHeight: 660 } as const;

/** Media-query keys for Griffel's `makeStyles`. Written here so no screen has its own pixel number. */
export const media = {
  narrow: `@media (max-width: ${BREAKPOINT.narrow - 1}px)`,
  /** The shortcut hint shows only where there is a mouse or trackpad and room. */
  keyHint: `@media (hover: hover) and (pointer: fine) and (min-width: ${BREAKPOINT.threePanes}px)`,
  /** The command control shows its words (not only the icon) from here. */
  wideHeader: `@media (min-width: ${BREAKPOINT.threePanes}px)`,
  /** A phone, or a window too short for a box and a list: the command bar fills the screen. */
  small: `@media (max-width: ${BREAKPOINT.narrow - 1}px), (max-height: ${BREAKPOINT.paneHeight - 1}px)`,
  notNarrow: `@media (min-width: ${BREAKPOINT.narrow}px)`,
  wide: `@media (min-width: ${BREAKPOINT.wide}px)`,
  belowWide: `@media (max-width: ${BREAKPOINT.wide - 1}px)`,
  /** Two panes that scroll on their own need room: wide and tall enough (400% zoom is neither). */
  twoPane: `@media (min-width: ${BREAKPOINT.wide}px) and (min-height: ${BREAKPOINT.paneHeight}px)`,
  /** The review desk has a sign-off area under its work pane, so it needs 60 px more than the request form (ARCH-evidence-desk ADR-E5). */
  desk: `@media (min-width: ${BREAKPOINT.wide}px) and (min-height: ${BREAKPOINT.deskHeight}px)`,
  /** The editor fills the window and its panes scroll on their own; under it, one column and ordinary page scrolling (a high zoom too). */
  workspace: `@media (min-width: ${BREAKPOINT.workspace}px) and (min-height: ${BREAKPOINT.paneHeight}px)`,
  // Two and three panes never hold together: rules under two media keys that do are not applied in the order they are written.
  twoOfThree: `@media (min-width: ${BREAKPOINT.workspace}px) and (max-width: ${BREAKPOINT.threePanes - 0.02}px) and (min-height: ${BREAKPOINT.paneHeight}px)`,
  threePanes: `@media (min-width: ${BREAKPOINT.threePanes}px) and (min-height: ${BREAKPOINT.paneHeight}px)`,
} as const;

/** `matchMedia` queries for behaviour that cannot be done in CSS (the step bar collapsing to a menu). */
export const mediaQuery = {
  narrow: `(max-width: ${BREAKPOINT.narrow - 1}px)`,
  small: `(max-width: ${BREAKPOINT.narrow - 1}px), (max-height: ${BREAKPOINT.paneHeight - 1}px)`,
  twoPane: `(min-width: ${BREAKPOINT.wide}px) and (min-height: ${BREAKPOINT.paneHeight}px)`,
  desk: `(min-width: ${BREAKPOINT.wide}px) and (min-height: ${BREAKPOINT.deskHeight}px)`,
  /** Not `media.workspace`: the editor is one column. (A zoomed window can be 899.5 wide, so the edge is just under the breakpoint.) */
  oneColumn: `(max-width: ${BREAKPOINT.workspace - 0.02}px), (max-height: ${BREAKPOINT.paneHeight - 0.02}px)`,
  /** `media.workspace` without room for the third pane. */
  twoOfThree: `(min-width: ${BREAKPOINT.workspace}px) and (max-width: ${BREAKPOINT.threePanes - 0.02}px) and (min-height: ${BREAKPOINT.paneHeight}px)`,
} as const;

/** The height of the test-version bar: the one value the bar, the window fill and the sticky offset all count. */
const BANNER = u(7);

/** The window height minus the header, the mock banner and the page's top and bottom padding. */
const fillBy = (unit: 'vh' | 'dvh'): string =>
  `calc(100${unit} - ${u(12)} - ${BANNER} - ${tokens.spacingVerticalL} - ${tokens.spacingVerticalL})`;

export const density = {
  /** Gaps between things. Tokens already on the grid: 4, 8, 12, 16, 24. */
  gap: {
    tight: tokens.spacingVerticalXS,
    inline: tokens.spacingHorizontalS,
    field: tokens.spacingVerticalM,
    section: tokens.spacingVerticalL,
    page: tokens.spacingVerticalXXL,
  },
  /** Padding inside a card, a row or a notice. */
  pad: {
    cardV: tokens.spacingVerticalM,
    cardH: tokens.spacingHorizontalL,
    rowV: tokens.spacingVerticalS,
    rowH: tokens.spacingHorizontalM,
    controlH: tokens.spacingHorizontalM,
  },
  size: {
    /** Medium controls (buttons, inputs). Never large. */
    control: u(8),
    /** Smallest pointer target (WCAG 2.2 target size, minimum). */
    target: u(6),
    header: u(12),
    banner: BANNER,
    /** A request row in a list. */
    row: u(11),
    logo: u(7),
    /** The numbered circle in the step bar. */
    dot: u(6),
    /** The ring drawn around a focused or current element. */
    ring: tokens.strokeWidthThick,
    rule: tokens.strokeWidthThickest,
  },
  width: {
    /** The question column of a one-question-per-page form. */
    form: u(180),
    /** A read page (a request, a confirmation). */
    read: u(220),
    /** The widest content on any page; the header lines up with it. */
    page: u(330),
    /** The picker's narrow column and the home page's side card. */
    side: u(90),
    /** A grid cell that holds a card. */
    card: u(60),
    /** The quote and answer text must not run past a readable measure. */
    measure: u(170),
    /** The section outline of a staff form. */
    outline: u(60),
    /** The step bar's items stop shrinking here, then the bar scrolls. */
    step: u(22),
    /** A column of labels beside values. */
    term: u(40),
    /** The side column of the analyst's workspace (next steps, routing, what the submitter said). */
    rail: u(96),
    /** The definition editor: the navigator on the left and the tabbed rail (preview, checks, changes) on the right. */
    navigator: u(75),
    editorRail: u(96),
    /** The command bar: wide enough for a title and a reference, never wider than the window (the bar sets that). */
    command: u(150),
    /** A text box that holds a short name or a number. */
    shortInput: u(48),
  },
  /** The most a long text box in the editor grows before it scrolls inside itself (12 lines). */
  growMax: u(60),
  /** A pane of the editor: the fade at an edge with more behind it, and the most the notices above the panes may take. */
  paneFade: u(2),
  noticesMax: '30vh',
  /** How far under the top of the window a section heading counts as "the current one" while scrolling. */
  scrollTop: u(20),
  /** Height that fills the window under the app chrome. A Griffel fallback list: `vh` first, `dvh` where supported. */
  fill: [fillBy('vh'), fillBy('dvh')] as string[],
  /** The tallest the sign-off area may be in two panes: 40% of the window. A Griffel fallback list like `fill`. */
  /** The most a step's text box grows before it scrolls inside itself, so the step's button stays in view where the foot is short. */
  stepBoxMax: '12vh',
  deskFooterMax: ['30vh', '30dvh'] as string[],
  /** Sticky offset under the product header and the mock banner. */
  stickyTop: `calc(${u(12)} + ${BANNER} + ${tokens.spacingVerticalL})`,
} as const;

/** Type styles. Spread one into `makeStyles`; never set a font size by hand. */
export const textStyle = {
  /** The one page title (h1): 20 semibold. */
  pageTitle: {
    fontSize: tokens.fontSizeBase500,
    lineHeight: tokens.lineHeightBase500,
    fontWeight: tokens.fontWeightSemibold,
    margin: 0,
  },
  /** A section or card heading (h2, h3), and the label of the one question on a page: 16 semibold. */
  heading: {
    fontSize: tokens.fontSizeBase400,
    lineHeight: tokens.lineHeightBase400,
    fontWeight: tokens.fontWeightSemibold,
    margin: 0,
  },
  /** A question label where many questions share a screen: 14 semibold. */
  labelDense: {
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    fontWeight: tokens.fontWeightSemibold,
  },
  /** Body text: 14. */
  body: { fontSize: tokens.fontSizeBase300, lineHeight: tokens.lineHeightBase300 },
  /** Hints, metadata and captions: 12, the smallest text there is. */
  small: { fontSize: tokens.fontSizeBase200, lineHeight: tokens.lineHeightBase200 },
} as const satisfies Record<string, GriffelStyle>;

/** Text that only a screen reader reads (a live announcement, a state word beside an icon). */
export const visuallyHidden: GriffelStyle = {
  position: 'absolute',
  width: '1px',
  height: '1px',
  marginTop: '-1px',
  marginLeft: '-1px',
  overflowX: 'hidden',
  overflowY: 'hidden',
  clipPath: 'inset(50%)',
  whiteSpace: 'nowrap',
};
