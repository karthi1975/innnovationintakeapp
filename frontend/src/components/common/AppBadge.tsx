/**
 * AppBadge: a status chip. It always carries a text label (never colour alone) and uses a
 * dark-on-tint pairing that meets WCAG 2.1 AA contrast.
 */
import { Badge, makeStyles, mergeClasses, tokens, type BadgeProps } from '@fluentui/react-components';
import { statusTint } from '../../theme/colors.ts';
import { border } from './styles.ts';

export type AppBadgeVariant = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

export interface AppBadgeProps extends Omit<BadgeProps, 'appearance' | 'color'> {
  variant?: AppBadgeVariant;
}

const tint = (v: AppBadgeVariant) => ({
  backgroundColor: statusTint[v].background,
  color: statusTint[v].foreground,
  ...border(statusTint[v].border),
});

const useStyles = makeStyles({
  // Fluent draws its own ring inside the badge (`::after`, border colour inherited). With the edge set on the element below, the two
  // sat side by side as one heavy double line, so the ring is off and the one thin edge is ours.
  base: { fontWeight: tokens.fontWeightSemibold, whiteSpace: 'nowrap', '::after': { display: 'none' } },
  success: tint('success'),
  warning: tint('warning'),
  danger: tint('danger'),
  info: tint('info'),
  neutral: tint('neutral'),
});

export function AppBadge({ variant = 'neutral', className, children, ...rest }: AppBadgeProps) {
  const styles = useStyles();
  return (
    <Badge appearance="filled" shape="rounded" className={mergeClasses(styles.base, styles[variant], className)} {...rest}>
      {children}
    </Badge>
  );
}
