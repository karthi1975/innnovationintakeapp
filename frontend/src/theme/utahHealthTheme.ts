/**
 * Fluent UI v9 themes for University of Utah Health, built from the Utah-red ramp.
 * Fluent's brand-index mapping is opinionated, so the brand background triad is pinned
 * explicitly (#BE0000 / #A00000 / #890000) to guarantee exact hover and pressed colours.
 */
import { createDarkTheme, createLightTheme, type Theme } from '@fluentui/react-components';
import { brand, utahRedRamp } from './colors.ts';
import { action } from './semantic.ts';

export const FONT_FAMILY = brand.fontFamily;

const brandPins = {
  colorBrandBackground: brand.red,
  colorBrandBackgroundHover: brand.redDark,
  colorBrandBackgroundPressed: brand.redDarker,
  colorCompoundBrandForeground1: brand.red,
  colorCompoundBrandForeground1Hover: brand.redDark,
  colorCompoundBrandForeground1Pressed: brand.redDarker,
  colorCompoundBrandStroke: brand.red,
  colorCompoundBrandStrokeHover: brand.redDark,
} as const;

export const utahHealthTheme: Theme = {
  ...createLightTheme(utahRedRamp),
  fontFamilyBase: FONT_FAMILY,
  ...brandPins,
  // Links are dark teal; red is not a link colour. Raw Fluent links (error summary, save status, field frame) follow without being edited.
  colorBrandForegroundLink: action.quiet,
  colorBrandForegroundLinkHover: action.quietHover,
  colorBrandForegroundLinkPressed: action.quietHover,
  colorBrandForegroundLinkSelected: action.quiet,
  colorNeutralBackground3: brand.background,
};

export const utahHealthDarkTheme: Theme = {
  ...createDarkTheme(utahRedRamp),
  fontFamilyBase: FONT_FAMILY,
  ...brandPins,
};
