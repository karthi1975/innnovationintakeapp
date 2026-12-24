/**
 * AppButton: the app's standard button (Fluent Button) in the Utah Health look.
 * Variants: primary, secondary, danger, ghost. Disabled buttons that block an action must be
 * explained next to them (HCI Constraints); prefer `aria-disabled` plus a visible reason when
 * the reason would otherwise be lost to keyboard users.
 */
import {
  Button as FluentButton,
  buttonClassNames,
  makeStyles,
  mergeClasses,
  tokens,
  type ButtonProps,
  type GriffelStyle,
} from '@fluentui/react-components';
import { brand } from '../../theme/colors.ts';
import { action, border as edge, danger, surface, text } from '../../theme/semantic.ts';
import { density, textStyle } from '../../theme/density.ts';
import { border, pad, radius } from './styles.ts';

export type AppButtonVariant = 'primary' | 'secondary' | 'danger' | 'dangerQuiet' | 'ghost';

export interface AppButtonProps extends Omit<ButtonProps, 'appearance' | 'as'> {
  variant?: AppButtonVariant;
  /** Full-width button. */
  block?: boolean;
}

/**
 * Unavailable (`disabled` or `aria-disabled`, which `disabledFocusable` sets): the same look for every variant, so a
 * blocked action never reads as available (HCI Constraints). It does not rely on colour: a solid quiet edge and a
 * not-allowed cursor go with the quiet grey fill. Only solid edges are used here (dotted is kept for unchecked AI text). Slate grey on the
 * page grey is 5.3:1 (WCAG 2.1 AA 1.4.3).
 * Hover and press are restated so the variant's own red or grey does not come back.
 */
const unavailableLook: GriffelStyle = {
  ...border(edge.quiet),
  color: text.muted,
  backgroundColor: surface.page,
  cursor: 'not-allowed',
  boxShadow: 'none',
};
const unavailable = (selector: string): GriffelStyle => ({
  [`&${selector}`]: unavailableLook,
  [`&${selector}:hover`]: unavailableLook,
  [`&${selector}:active`]: unavailableLook,
  [`&${selector}:hover:active`]: unavailableLook,
});

const iconColour = (color: string): GriffelStyle => ({ [`& .${buttonClassNames.icon}`]: { color } });

const useStyles = makeStyles({
  // Medium, never large (D-55): 32 high, 12 at the sides, 14 semibold. A pointer target is at least 24 x 24.
  base: {
    ...textStyle.body,
    fontWeight: tokens.fontWeightSemibold,
    minHeight: density.size.control,
    minWidth: density.size.target,
    ...radius(tokens.borderRadiusMedium),
    ...pad(tokens.spacingVerticalXS, density.pad.controlH),
  },
  block: { width: '100%' },
  unavailable: { ...unavailable('[aria-disabled="true"]'), ...unavailable(':disabled') },
  primary: {
    ...border(brand.red),
    color: brand.white,
    backgroundColor: brand.red,
    ':hover': { color: brand.white, backgroundColor: brand.redDark },
    ':active': { color: brand.white, backgroundColor: brand.redDarker },
  },
  secondary: {
    ...border(brand.slateGray),
    color: brand.bodyText,
    backgroundColor: brand.white,
    ':hover': { color: brand.white, backgroundColor: brand.slateGray },
  },
  danger: {
    ...border(brand.redDarker),
    color: brand.white,
    backgroundColor: brand.redDarker,
    ':hover': { color: brand.white, backgroundColor: '#6F0000' },
  },
  // Outlined, not filled: a destructive step that is quiet in weight but never looks harmless. Dark red on white is 10.2:1.
  dangerQuiet: {
    ...border(danger),
    color: danger,
    backgroundColor: surface.card,
    ':hover': { color: danger, backgroundColor: '#F9DEDE', ...iconColour(danger) },
    ':active': { color: danger, backgroundColor: '#F9DEDE', ...iconColour(danger) },
    ':hover:active,:active:focus-visible': { color: danger, backgroundColor: '#F9DEDE', ...iconColour(danger) },
    ...iconColour(danger),
  },
  // Quiet: dark teal, never red. Fluent colours the icon of a subtle button with a brand foreground that is Utah Red here,
  // so the icon is restated in the same nested form Fluent uses, or Griffel would not replace it.
  ghost: {
    ...border('transparent'),
    color: action.quiet,
    backgroundColor: 'transparent',
    ...iconColour(action.quiet),
    ':hover': { backgroundColor: brand.saltFlat, color: action.quietHover, ...iconColour(action.quietHover) },
    ':active': { backgroundColor: brand.saltFlat, color: action.quietHover, ...iconColour(action.quietHover) },
    ':hover:active,:active:focus-visible': { backgroundColor: brand.saltFlat, color: action.quietHover, ...iconColour(action.quietHover) },
  },
});

const APPEARANCE: Record<AppButtonVariant, ButtonProps['appearance']> = {
  primary: 'primary',
  secondary: 'secondary',
  danger: 'primary',
  dangerQuiet: 'outline',
  ghost: 'subtle',
};

export function AppButton({ variant = 'secondary', block, className, children, ...rest }: AppButtonProps) {
  const styles = useStyles();
  const props = {
    ...rest,
    appearance: APPEARANCE[variant],
    'data-variant': variant,
    className: mergeClasses(styles.base, styles[variant], block && styles.block, styles.unavailable, className),
  } as ButtonProps;
  return <FluentButton {...props}>{children}</FluentButton>;
}
