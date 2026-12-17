import { readFileSync } from 'fs';
import { join } from 'path';

import { contrastRatio, theme } from '../lib/theme';

/** Screens already converted to the theme: no literal colors, no weight 900. Grows per task. */
const SCREEN_FILES_WITHOUT_LOOSE_COLORS = [
  'components/ui/GameText.tsx',
  'components/ui/GameButton.tsx',
  'app/_layout.tsx',
  'app/game.tsx',
  'components/PremiumOfferModal.tsx',
  'components/FirstRunTutorial.tsx',
  'components/TrackingPrePrompt.tsx',
  'components/DeckPreviewSheet.tsx',
  'app/index.tsx',
  'components/RotatePhoneHint.tsx',
  'components/PracticeDoneOverlay.tsx',
];

const LOOSE_COLOR = /#[0-9A-Fa-f]{3,8}\b|rgba?\(/;

describe('sem cor solta', () => {
  test.each(SCREEN_FILES_WITHOUT_LOOSE_COLORS)('%s só usa cores do tema', (file) => {
    const source = readFileSync(join(__dirname, '..', file), 'utf8');
    const offending = source.split('\n').filter((line) => LOOSE_COLOR.test(line));

    expect(offending).toEqual([]);
  });

  test.each(SCREEN_FILES_WITHOUT_LOOSE_COLORS)('%s não usa peso 900', (file) => {
    const source = readFileSync(join(__dirname, '..', file), 'utf8');

    expect(source).not.toMatch(/fontWeight:\s*'900'/);
  });
});

const AA = 4.5;

describe('contraste', () => {
  test('contrastRatio segue a fórmula WCAG', () => {
    expect(contrastRatio('#FFFFFF', '#000000')).toBeCloseTo(21, 1);
    expect(contrastRatio('#777777', '#777777')).toBe(1);
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 1);
  });

  const { colors } = theme;
  const pairs: [keyof typeof colors, keyof typeof colors][] = [
    ['text', 'background'],
    ['textMuted', 'background'],
    ['accent', 'background'],
    ['text', 'surface'],
    ['textMuted', 'surface'],
    ['accent', 'surface'],
    ['onAccent', 'accent'],
    ['onAccent', 'correct'],
    ['onAccent', 'pass'],
  ];

  test.each(pairs)('%s sobre %s passa no AA', (foreground, background) => {
    expect(contrastRatio(colors[foreground], colors[background])).toBeGreaterThanOrEqual(AA);
  });

  test('nenhum tamanho de texto do tema é menor que 13', () => {
    for (const variant of Object.values(theme.type)) {
      expect(variant.fontSize).toBeGreaterThanOrEqual(13);
    }
  });
});
