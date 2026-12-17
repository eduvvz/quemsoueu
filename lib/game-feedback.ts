import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

type SoundName = 'correct' | 'pass' | 'tick' | 'tickUrgent' | 'countdown' | 'end';

const SOUND_SOURCES: Record<SoundName, number> = {
  correct: require('../assets/sounds/correct.wav'),
  pass: require('../assets/sounds/pass.wav'),
  tick: require('../assets/sounds/tick.wav'),
  tickUrgent: require('../assets/sounds/tick-urgent.wav'),
  countdown: require('../assets/sounds/countdown.wav'),
  end: require('../assets/sounds/end.wav'),
};

let players: Partial<Record<SoundName, AudioPlayer>> = {};
let preparePromise: Promise<void> | null = null;
let generation = 0;
// Players that already played once: AVPlayer stays at the end after finishing, so a
// replay has to wait for the seek back to 0 or it plays nothing.
const playedPlayers = new WeakSet<AudioPlayer>();

function warn(message: string, error: unknown) {
  console.warn(`[game-feedback] ${message}`, error);
}

function playSound(name: SoundName) {
  const player = players[name];

  if (!player) {
    return;
  }

  const needsRewind = playedPlayers.has(player) || (player.currentTime ?? 0) > 0;

  if (!needsRewind) {
    player.play();
    playedPlayers.add(player);
    return;
  }

  let seek: Promise<unknown>;

  try {
    seek = Promise.resolve(player.seekTo(0));
  } catch (error) {
    warn('seekTo failed', error);
    return;
  }

  seek.then(
    () => {
      // Released (or replaced) while seeking: never touch a removed player.
      if (players[name] !== player) {
        return;
      }

      try {
        player.play();
      } catch (error) {
        warn('play failed', error);
      }
    },
    (error) => warn('seekTo failed', error)
  );
}

function runHaptic(task: () => Promise<void>) {
  task().catch((error) => warn('haptics failed', error));
}

async function doPrepare(ownGeneration: number) {
  await setAudioModeAsync({
    playsInSilentMode: true,
    interruptionMode: 'mixWithOthers',
  });

  if (ownGeneration !== generation) {
    return;
  }

  const created: Partial<Record<SoundName, AudioPlayer>> = {};

  for (const name of Object.keys(SOUND_SOURCES) as SoundName[]) {
    created[name] = createAudioPlayer(SOUND_SOURCES[name]);
  }

  if (ownGeneration !== generation) {
    removePlayers(created);
    return;
  }

  players = created;
}

function removePlayers(set: Partial<Record<SoundName, AudioPlayer>>) {
  for (const player of Object.values(set)) {
    try {
      player?.remove();
    } catch (error) {
      warn('release failed', error);
    }
  }
}

export const gameFeedback = {
  prepare(): Promise<void> {
    if (Platform.OS === 'web') {
      return Promise.resolve();
    }

    if (!preparePromise) {
      const ownGeneration = generation;

      preparePromise = doPrepare(ownGeneration).catch((error) => {
        warn('prepare failed', error);

        if (ownGeneration === generation) {
          preparePromise = null;
        }
      });
    }

    return preparePromise;
  },

  // Silences everything but keeps the players loaded, so the next screen that plays a
  // sound (or the next round) does not pay the load cost again.
  stopAll() {
    for (const player of Object.values(players)) {
      try {
        player?.pause();
      } catch (error) {
        warn('stop failed', error);
      }
    }
  },

  release() {
    const current = players;

    generation += 1;
    players = {};
    preparePromise = null;
    removePlayers(current);
  },

  correct() {
    try {
      playSound('correct');
      runHaptic(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
    } catch (error) {
      warn('correct failed', error);
    }
  },

  pass() {
    try {
      playSound('pass');
      runHaptic(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
    } catch (error) {
      warn('pass failed', error);
    }
  },

  tick(urgent: boolean) {
    try {
      playSound(urgent ? 'tickUrgent' : 'tick');
      runHaptic(() => Haptics.selectionAsync());
    } catch (error) {
      warn('tick failed', error);
    }
  },

  countdown() {
    try {
      playSound('countdown');
      runHaptic(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));
    } catch (error) {
      warn('countdown failed', error);
    }
  },

  end() {
    try {
      playSound('end');
      runHaptic(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning));
    } catch (error) {
      warn('end failed', error);
    }
  },
};
