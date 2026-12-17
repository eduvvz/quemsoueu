import { contrastRatio, theme } from '../lib/theme';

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
