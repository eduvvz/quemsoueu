type FakePlayer = {
  currentTime: number;
  seekTo: jest.Mock;
  play: jest.Mock;
  pause: jest.Mock;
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
        currentTime: 0,
        seekTo: jest.fn(() => seekToImpl()),
        play: jest.fn(),
        pause: jest.fn(),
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
    // Only a player that is not at the start seeks before playing.
    created.forEach((player) => {
      player.currentTime = 0.3;
    });

    expect(() => gameFeedback.pass()).not.toThrow();
    await flush();
    await flush();

    expect(unhandled).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith('[game-feedback] seekTo failed', expect.any(Error));

    process.off('unhandledRejection', unhandled);
    warn.mockRestore();
  });

  it('a player past the start plays only after seekTo(0) resolves', async () => {
    const pending = gameFeedback.prepare();
    audioModeResolvers[0]();
    await pending;

    let resolveSeek: () => void = () => {};
    seekToImpl = () => new Promise<void>((resolve) => (resolveSeek = resolve));
    created.forEach((player) => {
      player.currentTime = 0.4;
    });

    gameFeedback.tick(false);
    const ticking = created.filter((player) => player.seekTo.mock.calls.length > 0);
    expect(ticking).toHaveLength(1);
    expect(ticking[0].seekTo).toHaveBeenCalledWith(0);
    expect(ticking[0].play).not.toHaveBeenCalled();

    resolveSeek();
    await flush();

    expect(ticking[0].play).toHaveBeenCalledTimes(1);
  });

  it('a player at the start plays right away, and seeks on the replay', async () => {
    const pending = gameFeedback.prepare();
    audioModeResolvers[0]();
    await pending;

    gameFeedback.tick(false);
    const ticking = created.filter((player) => player.play.mock.calls.length > 0);
    expect(ticking).toHaveLength(1);
    expect(ticking[0].seekTo).not.toHaveBeenCalled();

    // Finished playing: AVPlayer may report currentTime 0 again, but it still has to seek.
    gameFeedback.tick(false);
    expect(ticking[0].seekTo).toHaveBeenCalledTimes(1);
    expect(ticking[0].play).toHaveBeenCalledTimes(1);

    await flush();
    expect(ticking[0].play).toHaveBeenCalledTimes(2);
  });

  it('prepare, stopAll, play still works without a new prepare', async () => {
    const pending = gameFeedback.prepare();
    audioModeResolvers[0]();
    await pending;

    gameFeedback.stopAll();

    created.forEach((player) => {
      expect(player.pause).toHaveBeenCalledTimes(1);
      expect(player.remove).not.toHaveBeenCalled();
    });

    gameFeedback.countdown();

    expect(created).toHaveLength(6);
    expect(audioModeResolvers).toHaveLength(1);
    expect(created.filter((player) => player.play.mock.calls.length > 0)).toHaveLength(1);
  });

  it('stopAll never throws when a player fails to pause', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const pending = gameFeedback.prepare();
    audioModeResolvers[0]();
    await pending;

    created[0].pause.mockImplementation(() => {
      throw new Error('pause failed');
    });

    expect(() => gameFeedback.stopAll()).not.toThrow();
    expect(created[1].pause).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith('[game-feedback] stop failed', expect.any(Error));

    warn.mockRestore();
  });
});
