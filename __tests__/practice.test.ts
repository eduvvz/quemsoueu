import { i18n } from '../lib/i18n';
import { getPracticeItems, PRACTICE_ITEM_IDS } from '../lib/practice';

describe('cartas do treino', () => {
  test('são 3 cartas fáceis, nesta ordem', () => {
    expect(PRACTICE_ITEM_IDS).toEqual(['animals_1', 'food_1', 'animals_4']);
    expect(getPracticeItems().map((item) => item.id)).toEqual(['animals_1', 'food_1', 'animals_4']);
  });

  test.each([
    ['pt', 'Treino · 1 de 3'],
    ['en', 'Practice · 1 of 3'],
    ['es', 'Práctica · 1 de 3'],
  ])('%s: o topo mostra o progresso do treino', (locale, expected) => {
    expect(i18n.t('app.game.practiceProgress', { current: 1, total: 3, locale })).toBe(expected);
    expect(i18n.t('app.game.practiceLabel', { locale })).toMatch(/^\[missing/);
  });

  test('todas existem no catálogo, com nome', () => {
    expect(getPracticeItems().map((item) => i18n.t(item.nameKey, { locale: 'pt' }))).toEqual([
      'Cachorro',
      'Pizza',
      'Elefante',
    ]);
  });
});
