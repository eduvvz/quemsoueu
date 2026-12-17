type FakePlayer = {
  seekTo: jest.Mock;
  play: jest.Mock;
  remove: jest.Mock;
};

let created: FakePlayer[];
let audioModeResolvers: (() => void)[];
let seekToImpl: () => Promise<void>;
let gameFeedback: typeof import('@/lib/game-feedback').gameFeedback;

beforeEach(() => {
  jest.resetModules();
  created = [];
  audioModeResolvers = [];
  seekToImpl = () => Promise.resolve();

  jest.doMock('expo-audio', () => ({
    setAudioModeAsync: jest.fn(
      () => new Promise<void>((resolve) => audioModeResolvers.push(resolve))
    ),
    createAudioPlayer: jest.fn(() => {
      const player: FakePlayer = {
        seekTo: jest.fn(() => seekToImpl()),
        play: jest.fn(),
        remove: jest.fn(),
      };
      created.push(player);
      return player;
    }),
  }));
  jest.doMock('expo-haptics', () => ({
    notificationAsync: jest.fn(() => Promise.resolve()),
    impactAsync: jest.fn(() => Promise.resolve()),
    selectionAsync: jest.fn(() => Promise.resolve()),
    NotificationFeedbackType: { Success: 'success', Warning: 'warning' },
    ImpactFeedbackStyle: { Light: 'light', Medium: 'medium' },
  }));

  gameFeedback = require('@/lib/game-feedback').gameFeedback;
});

const flush = () => new Promise((resolve) => setImmediate(resolve));

describe('gameFeedback', () => {
  it('release during an in-flight prepare keeps no players', async () => {
    const pending = gameFeedback.prepare();

    gameFeedback.release();
    audioModeResolvers.forEach((resolve) => resolve());
    await pending;

    expect(created.every((player) => player.remove.mock.calls.length === 1)).toBe(true);

    gameFeedback.correct();
    expect(created.every((player) => player.play.mock.calls.length === 0)).toBe(true);
  });

  it('shares one in-flight prepare and creates players once', async () => {
    const first = gameFeedback.prepare();
    const second = gameFeedback.prepare();

    expect(second).toBe(first);
    expect(audioModeResolvers).toHaveLength(1);

    audioModeResolvers[0]();
    await first;

    expect(created).toHaveLength(6);
  });

  it('prepare, release, prepare works and plays', async () => {
    const first = gameFeedback.prepare();
    audioModeResolvers[0]();
    await first;
    gameFeedback.release();

    expect(created).toHaveLength(6);
    created.forEach((player) => expect(player.remove).toHaveBeenCalledTimes(1));

    const second = gameFeedback.prepare();
    audioModeResolvers[1]();
    await second;

    expect(created).toHaveLength(12);

    gameFeedback.correct();
    const playing = created.slice(6).filter((player) => player.play.mock.calls.length > 0);
    expect(playing).toHaveLength(1);
  });

  it('a seekTo rejection does not throw or go unhandled', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const unhandled = jest.fn();
    process.on('unhandledRejection', unhandled);

    const pending = gameFeedback.prepare();
    audioModeResolvers[0]();
    await pending;

    seekToImpl = () => Promise.reject(new Error('seek failed'));

    expect(() => gameFeedback.pass()).not.toThrow();
    await flush();
    await flush();

    expect(unhandled).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith('[game-feedback] seekTo failed', expect.any(Error));

    process.off('unhandledRejection', unhandled);
    warn.mockRestore();
  });
});
