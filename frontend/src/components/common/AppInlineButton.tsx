/**
 * AppInlineButton: an action that reads as a link inside a sentence ("... until 7 questions are answered: Title, Problem.").
 * A real `<button>` (it does something, it does not go anywhere), inline so it wraps with the text and the punctuation
 * after it stays attached. Inside a sentence the WCAG 2.2 target size minimum (2.5.8) does not apply; the text's own
 * line height spaces the lines apart. The focus ring is the same as AppLink's.
 */
import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import type { ButtonHTMLAttributes } from 'react';
import { brand } from '../../theme/colors.ts';
import { action } from '../../theme/semantic.ts';

export type AppInlineButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type'>;

const useStyles = makeStyles({
  button: {
    display: 'inline',
    font: 'inherit',
    fontWeight: tokens.fontWeightRegular,
    textAlign: 'start',
    color: action.quiet,
    backgroundColor: 'transparent',
    cursor: 'pointer',
    textDecorationLine: 'underline',
    textUnderlineOffset: tokens.strokeWidthThick,
    borderTopWidth: 0,
    borderRightWidth: 0,
    borderBottomWidth: 0,
    borderLeftWidth: 0,
    paddingTop: 0,
    paddingRight: 0,
    paddingBottom: 0,
    paddingLeft: 0,
    ':hover': { color: action.quietHover },
    ':focus-visible': { outlineWidth: tokens.strokeWidthThicker, outlineStyle: 'solid', outlineColor: brand.red, outlineOffset: tokens.strokeWidthThick },
  },
});

export function AppInlineButton({ className, ...rest }: AppInlineButtonProps) {
  const styles = useStyles();
  return <button type="button" {...rest} className={mergeClasses(styles.button, className)} />;
}
