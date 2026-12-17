/**
 * "Noite de festa": dark grape background, yellow word. The only place in the game
 * screens where colors, fonts and sizes are defined (see __tests__/theme.test.ts).
 */
const fonts = {
  medium: 'Rubik_500Medium',
  bold: 'Rubik_700Bold',
  extraBold: 'Rubik_800ExtraBold',
} as const;

export const theme = {
  colors: {
    background: '#1B1036',
    surface: '#2E2152',
    surfaceRaised: '#3A2B66',
    text: '#FFFFFF',
    textMuted: '#B7A9E0',
    accent: '#FFD84D',
    accentShadow: '#C9A21C',
    onAccent: '#1B1036',
    correct: '#19C37D',
    pass: '#FF5A4E',
    overlay: 'rgba(11, 6, 24, 0.72)',
  },
  fonts,
  type: {
    word: { fontSize: 64, lineHeight: 66, fontFamily: fonts.extraBold },
    display: { fontSize: 56, lineHeight: 58, fontFamily: fonts.extraBold },
    title: { fontSize: 28, lineHeight: 32, fontFamily: fonts.extraBold },
    heading: { fontSize: 20, lineHeight: 24, fontFamily: fonts.bold },
    body: { fontSize: 16, lineHeight: 22, fontFamily: fonts.medium },
    label: { fontSize: 13, lineHeight: 16, fontFamily: fonts.bold },
  },
  radius: { sm: 10, md: 16, lg: 24, pill: 999 },
  space: { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 },
} as const;

export type ThemeColor = keyof typeof theme.colors;
export type TypeVariant = keyof typeof theme.type;

function relativeLuminance(hex: string) {
  const value = hex.replace('#', '');
  const channels = [0, 2, 4].map((start) => parseInt(value.slice(start, start + 2), 16) / 255);
  const [r, g, b] = channels.map((channel) =>
    channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  );

  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2.x contrast ratio between two `#RRGGBB` colors (1 to 21). */
export function contrastRatio(foreground: string, background: string) {
  const first = relativeLuminance(foreground);
  const second = relativeLuminance(background);
  const lighter = Math.max(first, second);
  const darker = Math.min(first, second);

  return (lighter + 0.05) / (darker + 0.05);
}
