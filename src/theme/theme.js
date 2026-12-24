// Colours: an indigo action colour (#4F46E5) on cool greys, and named colours that mean something (green done,
// amber working, red stuck or late, purple waiting on someone). The token names are the ones every screen already
// uses (brand, gray, green, ...), so screens restyle without edits.
//
// Scales: 50 and 100 are tints for backgrounds, 500 is the colour itself, 600 is text and icons in that
// colour, 700 is the strong form. In dark mode the scales flip like the grey one: 50/100 are dark tints and
// 600/700 are the lighter, readable shades.

const scale = (t50, t100, c500, c600, c700) => ({ 50: t50, 100: t100, 500: c500, 600: c600, 700: c700 });

export const lightColors = {
  brand: { 50: '#EEF0FF', 100: '#E0E2FF', 200: '#C7C4FF', 300: '#A5A0FA', 400: '#7C74F2', 500: '#635AEB', 600: '#4F46E5', 700: '#4338CA', 800: '#3730A3', 900: '#1E1B4B' },
  gray: { 50: '#F6F7F9', 100: '#F1F3F6', 200: '#E5E7EE', 300: '#D3D6E0', 400: '#9DA2B6', 500: '#5F6578', 600: '#444A5E', 700: '#31364A', 800: '#1E2233', 900: '#101323' },
  green: scale('#DDF7E8', '#B7EBCD', '#12B76A', '#056238', '#04502D'),
  yellow: scale('#FDF6CF', '#FBEA9A', '#EAB308', '#7A5B06', '#5F4604'),
  red: scale('#FEE7E5', '#FCCFCB', '#F04438', '#B42318', '#912018'),
  purple: scale('#F0EAFF', '#DED2FF', '#7A5AF8', '#5321C4', '#411A99'),
  blue: scale('#E6F0FF', '#CFE0FF', '#2E90FA', '#1550B0', '#10408C'),
  indigo: scale('#EEF0FF', '#D9DCFF', '#4F46E5', '#3730A3', '#2C2783'),
  amber: scale('#FDF0CD', '#FBE29D', '#F79009', '#8A4B08', '#6E3B06'),
  white: '#FFFFFF',
  black: '#000000',
  overlay: 'rgba(16, 19, 35, 0.45)',
  page: '#F6F7F9',
  rim: 'rgba(16, 19, 35, 0.08)',
};

export const darkColors = {
  brand: { 50: '#1B1A38', 100: '#25244A', 200: '#322F6B', 300: '#3F3A96', 400: '#5650C8', 500: '#6D66F0', 600: '#8B85F5', 700: '#ADA8FA', 800: '#C7C4FF', 900: '#EEF0FF' },
  gray: { 50: '#0B0C12', 100: '#1D1F2C', 200: '#2A2D3D', 300: '#3A3E52', 400: '#767C92', 500: '#9DA2B6', 600: '#C5C9D8', 700: '#D9DCE8', 800: '#E9EBF3', 900: '#F2F3F8' },
  green: scale('#0D3324', '#14503A', '#12B76A', '#75E0A7', '#A6F4C5'),
  yellow: scale('#362C0C', '#574710', '#EAB308', '#FDE272', '#FEF0A0'),
  red: scale('#4A1A17', '#6E2621', '#F04438', '#FDA29B', '#FECDC9'),
  purple: scale('#2D2154', '#44337D', '#7A5AF8', '#C3B5FD', '#DDD6FE'),
  blue: scale('#10284D', '#173B73', '#2E90FA', '#9CC4FF', '#C9DEFF'),
  indigo: scale('#25244A', '#322F6B', '#6D66F0', '#C7C4FF', '#E0E2FF'),
  amber: scale('#3D2C0B', '#5E4310', '#F79009', '#FEC84B', '#FEDF89'),
  white: '#14151F',
  black: '#FFFFFF',
  overlay: 'rgba(0, 0, 0, 0.6)',
  page: '#0B0C12',
  rim: 'rgba(255, 255, 255, 0.10)',
};

/**
 * Named label colours (status labels, dropdown options, group colours, tags). Same names as the backend
 * PALETTE (utils/columns.js); the same hex in both themes, with the text colour that stays readable on it.
 */
export const PALETTE = {
  green: { hex: '#00c875', ink: '#1f1f1f' },
  orange: { hex: '#fdab3d', ink: '#1f1f1f' },
  red: { hex: '#df2f4a', ink: '#ffffff' },
  grey: { hex: '#c4c4c4', ink: '#1f1f1f' },
  blue: { hex: '#579bfc', ink: '#1f1f1f' },
  purple: { hex: '#a25ddc', ink: '#ffffff' },
  dark_green: { hex: '#037f4c', ink: '#ffffff' },
  grass: { hex: '#9cd326', ink: '#1f1f1f' },
  yellow: { hex: '#ffcb00', ink: '#1f1f1f' },
  dark_orange: { hex: '#ff6d3b', ink: '#1f1f1f' },
  pink: { hex: '#ff158a', ink: '#ffffff' },
  berry: { hex: '#bb3354', ink: '#ffffff' },
  lipstick: { hex: '#ff5ac4', ink: '#1f1f1f' },
  dark_purple: { hex: '#784bd1', ink: '#ffffff' },
  indigo: { hex: '#5559df', ink: '#ffffff' },
  dark_blue: { hex: '#007eb5', ink: '#ffffff' },
  sky: { hex: '#66ccff', ink: '#1f1f1f' },
  aquamarine: { hex: '#4eccc6', ink: '#1f1f1f' },
  brown: { hex: '#7f5347', ink: '#ffffff' },
  black: { hex: '#333333', ink: '#ffffff' },
};
export const PALETTE_NAMES = Object.keys(PALETTE);

/** The one action colour (buttons, links, selection, focus) in both themes. */
export const BRAND = '#4F46E5';

/** The dark desktop sidebar (the same in light and dark mode). */
export const sidebar = { bg: '#111322', text: '#C3C7D9', active: '#272B47', heading: '#8F94AE' };

export const colors = lightColors;

export function getColors(theme) {
  return theme === 'dark' ? darkColors : lightColors;
}

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
};

export const radius = {
  sm: 6,
  md: 8,
  lg: 10,
  xl: 12,
  sheet: 22,
  full: 9999,
};

export const fontSize = {
  xs: 10,
  sm: 12,
  base: 14,
  md: 16,
  lg: 18,
  xl: 20,
  xxl: 24,
  xxxl: 30,
};

export const fontWeight = {
  normal: '400',
  medium: '500',
  semibold: '600',
  bold: '700',
};

// Type ramp: 11 / 12 / 13 / 14 / 20 / 24. Spread into a Text style: { ...type.title, color }.
export const type = {
  largeTitle: { fontSize: 24, lineHeight: 30, fontWeight: '700', letterSpacing: -0.4 },
  title: { fontSize: 20, lineHeight: 26, fontWeight: '700', letterSpacing: -0.3 },
  headline: { fontSize: 14, lineHeight: 20, fontWeight: '700', letterSpacing: -0.1 },
  body: { fontSize: 14, lineHeight: 21, fontWeight: '400' },
  callout: { fontSize: 13, lineHeight: 18, fontWeight: '500' },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: '500' },
  label: { fontSize: 11, lineHeight: 15, fontWeight: '600' },
};
