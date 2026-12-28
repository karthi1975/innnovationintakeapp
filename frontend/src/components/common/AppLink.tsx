/** AppLink: an in-app link (react-router) in the brand look. A link goes somewhere; a button does something. */
import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import type { RefAttributes } from 'react';
import { Link, type LinkProps } from 'react-router';
import { brand } from '../../theme/colors.ts';
import { action } from '../../theme/semantic.ts';

const useStyles = makeStyles({
  link: {
    color: action.quiet,
    fontWeight: tokens.fontWeightSemibold,
    textDecorationLine: 'underline',
    textUnderlineOffset: tokens.strokeWidthThick,
    ':hover': { color: action.quietHover },
    ':focus-visible': { outlineWidth: tokens.strokeWidthThicker, outlineStyle: 'solid', outlineColor: brand.red, outlineOffset: tokens.strokeWidthThick },
  },
});

export function AppLink({ className, ...rest }: LinkProps & RefAttributes<HTMLAnchorElement>) {
  const styles = useStyles();
  return <Link {...rest} className={mergeClasses(styles.link, typeof className === 'string' ? className : undefined)} />;
}
