// Griffel forbids the shorthand properties (border, padding, margin), so set the longhands.
import { tokens, type GriffelStyle } from '@fluentui/react-components';

export const pad = (vertical: string, horizontal: string): GriffelStyle => ({
  paddingTop: vertical,
  paddingBottom: vertical,
  paddingLeft: horizontal,
  paddingRight: horizontal,
});

export const border = (
  color: string,
  width: string = tokens.strokeWidthThin,
  style: 'solid' | 'dotted' = 'solid',
): GriffelStyle => ({
  borderTopWidth: width,
  borderRightWidth: width,
  borderBottomWidth: width,
  borderLeftWidth: width,
  borderTopStyle: style,
  borderRightStyle: style,
  borderBottomStyle: style,
  borderLeftStyle: style,
  borderTopColor: color,
  borderRightColor: color,
  borderBottomColor: color,
  borderLeftColor: color,
});

export const radius = (value: string): GriffelStyle => ({
  borderTopLeftRadius: value,
  borderTopRightRadius: value,
  borderBottomLeftRadius: value,
  borderBottomRightRadius: value,
});
