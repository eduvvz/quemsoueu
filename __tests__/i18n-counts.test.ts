import { i18n } from '../lib/i18n';

describe('contagens no singular e no plural', () => {
  test.each([
    ['pt', 'app.game.scoreCount', 1, '1 acerto'],
    ['pt', 'app.game.scoreCount', 4, '4 acertos'],
    ['en', 'app.game.scoreCount', 1, '1 correct'],
    ['es', 'app.game.scoreCount', 1, '1 acierto'],
    ['es', 'app.game.scoreCount', 3, '3 aciertos'],
    ['pt', 'app.game.correctCount', 1, 'acerto'],
    ['pt', 'app.game.correctCount', 2, 'acertos'],
    ['pt', 'app.game.passCount', 1, 'passe'],
    ['pt', 'app.game.passCount', 0, 'passes'],
    ['es', 'app.game.passCount', 1, 'pase'],
    ['en', 'app.game.passCount', 1, 'pass'],
  ])('%s %s com %i → %s', (locale, key, count, expected) => {
    expect(i18n.t(key, { count, locale })).toBe(expected);
  });
});
