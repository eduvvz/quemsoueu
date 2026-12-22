import { readFileSync } from 'fs';
import { join } from 'path';

import { i18n } from '../lib/i18n';

describe('tela de Categorias removida', () => {
  test.each(['pt', 'en', 'es'])('%s não tem mais os textos antigos', (locale) => {
    for (const key of [
      'app.categories.title',
      'app.home.startHint',
      'app.home.previewWord',
      'app.navigation.categories',
    ]) {
      expect(i18n.t(key, { locale })).toMatch(/^\[missing/);
    }
  });

  test.each(['app/game.tsx', 'app/index.tsx', 'app/_layout.tsx'])(
    '%s não aponta para /categories',
    (file) => {
      const source = readFileSync(join(__dirname, '..', file), 'utf8');

      expect(source).not.toMatch(/['"]\/categories['"]|name="categories"/);
    }
  );
});

const NEW_KEYS = [
  'app.home.pace',
  'app.home.paceA11y',
  'app.home.deckOfDay',
  'app.home.deckOfDayFree',
  'app.home.deckOfDayLeft',
  'app.home.todayBadge',
  'app.home.play',
  'app.home.allDecks',
  'app.home.mixName',
  'app.home.mixDescription',
  'app.home.lockedA11y',
  'app.home.adBadge',
  'app.home.adHint',
  'app.preview.moreCards',
  'app.preview.play',
  'app.preview.watchAd',
  'app.preview.adLoading',
  'app.preview.adCooldown',
  'app.preview.unlockAll',
  'app.preview.adRoundsLeft',
  'app.preview.close',
];

const OPTIONS = { seconds: 90, time: '6h', name: 'X', rounds: 5, count: 2 };

describe('textos da Home de decks e da prévia', () => {
  test.each(['pt', 'en', 'es'].flatMap((locale) => NEW_KEYS.map((key) => [locale, key])))(
    '%s tem %s',
    (locale, key) => {
      const text = i18n.t(key, { ...OPTIONS, locale });

      expect(text).not.toMatch(/^\[missing/);
      expect(text).not.toMatch(/%\{/);
    }
  );

  test.each([
    ['app.preview.moreCards', { count: 1 }, '+ 1 carta'],
    ['app.preview.moreCards', { count: 47 }, '+ 47 cartas'],
    ['app.preview.adRoundsLeft', { count: 1 }, 'Liberado por mais 1 rodada'],
    ['app.preview.adRoundsLeft', { count: 3 }, 'Liberado por mais 3 rodadas'],
    ['app.preview.watchAd', { rounds: 5 }, 'Ver 1 anúncio e jogar 5 rodadas'],
    ['app.preview.play', { seconds: 90 }, 'Jogar · 90 s'],
    ['app.home.pace', { seconds: 90 }, '⏱ 90 s'],
    ['app.home.deckOfDayLeft', { time: '6h' }, 'Grátis por mais 6h'],
    ['app.home.adHint', { rounds: 5 }, '📺 Decks com anúncio: veja 1 e jogue 5 rodadas'],
  ])('pt %s', (key, options, expected) => {
    expect(i18n.t(key, { ...options, locale: 'pt' })).toBe(expected);
  });
});
