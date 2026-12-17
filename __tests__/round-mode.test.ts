type RoundModeModule = typeof import('@/lib/round-mode');

let mockDisk: string | null;

jest.mock('expo-file-system', () => ({
  Paths: { document: 'doc' },
  File: class {
    get exists() {
      return mockDisk !== null;
    }
    textSync() {
      return mockDisk ?? '';
    }
    write(content: string) {
      mockDisk = content;
    }
  },
}));

function load(): RoundModeModule {
  let mod!: RoundModeModule;
  jest.isolateModules(() => {
    mod = require('@/lib/round-mode');
  });
  return mod;
}

beforeEach(() => {
  mockDisk = null;
});

describe('duração da rodada', () => {
  test('segundos de cada modo', () => {
    expect(load().ROUND_MODE_SECONDS).toEqual({ quick: 60, normal: 90, party: 120 });
  });

  test('o chip alterna 60 → 90 → 120 → 60', () => {
    const { nextRoundMode } = load();

    expect(nextRoundMode('quick')).toBe('normal');
    expect(nextRoundMode('normal')).toBe('party');
    expect(nextRoundMode('party')).toBe('quick');
  });

  test('reconhece só os modos existentes', () => {
    const { isRoundMode } = load();

    expect(isRoundMode('party')).toBe(true);
    expect(isRoundMode('fast')).toBe(false);
    expect(isRoundMode(undefined)).toBe(false);
  });

  test('sem arquivo salvo, a rodada é de 90 s', () => {
    expect(load().loadRoundMode()).toBe('normal');
  });

  test('valor salvo inválido volta para 90 s', () => {
    mockDisk = JSON.stringify({ roundMode: 'turbo' });

    expect(load().loadRoundMode()).toBe('normal');
  });

  test('arquivo corrompido volta para 90 s', () => {
    mockDisk = '{oops';
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    expect(load().loadRoundMode()).toBe('normal');
    warn.mockRestore();
  });

  test('a escolha fica salva para a próxima abertura', () => {
    load().saveRoundMode('party');

    expect(load().loadRoundMode()).toBe('party');
  });

  test('a partida nasce com a duração pedida no link', () => {
    const { roundModeFromParam } = load();

    expect(roundModeFromParam('party')).toBe('party');
    expect(roundModeFromParam('quick')).toBe('quick');
    expect(roundModeFromParam(undefined)).toBe('normal');
    expect(roundModeFromParam('turbo')).toBe('normal');
  });

  test('rota da partida', () => {
    expect(load().buildGameRoute(['food', 'animals'], 'party', 'mix')).toEqual({
      pathname: '/game',
      params: { categories: 'food,animals', autostart: 'party', source: 'mix' },
    });
  });
});
