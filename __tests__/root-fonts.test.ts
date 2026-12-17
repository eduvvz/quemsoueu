import { shouldHideSplash } from '../lib/splash';

describe('shouldHideSplash', () => {
  test('esconde quando as fontes carregaram', () => {
    expect(shouldHideSplash(true, null)).toBe(true);
  });

  test('esconde quando a fonte falhou, para o app abrir mesmo assim', () => {
    expect(shouldHideSplash(false, new Error('font failed'))).toBe(true);
  });

  test('segura enquanto carrega', () => {
    expect(shouldHideSplash(false, null)).toBe(false);
  });
});
