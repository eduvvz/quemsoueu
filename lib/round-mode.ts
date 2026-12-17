import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

const STORAGE_FILE_NAME = 'preferences.json';

export const ROUND_MODE_SECONDS = {
  quick: 60,
  normal: 90,
  party: 120,
} as const;

export type RoundMode = keyof typeof ROUND_MODE_SECONDS;

/** Where a round was started from, sent as the game's `source` param. */
export type StartSource = 'deck_of_day' | 'deck_preview' | 'mix';

const DEFAULT_ROUND_MODE: RoundMode = 'normal';
const ROUND_MODE_CYCLE: RoundMode[] = ['quick', 'normal', 'party'];

let cachedRoundMode: RoundMode | null = null;

export function isRoundMode(value: unknown): value is RoundMode {
  return typeof value === 'string' && value in ROUND_MODE_SECONDS;
}

/** Round length requested by the game's `autostart` param; 90 s when absent or unknown. */
export function roundModeFromParam(value: unknown): RoundMode {
  return isRoundMode(value) ? value : DEFAULT_ROUND_MODE;
}

/** The pace chip cycles 60 → 90 → 120 → 60 seconds. */
export function nextRoundMode(mode: RoundMode): RoundMode {
  return ROUND_MODE_CYCLE[(ROUND_MODE_CYCLE.indexOf(mode) + 1) % ROUND_MODE_CYCLE.length];
}

function getStorageFile() {
  if (Platform.OS === 'web') {
    return null;
  }

  return new File(Paths.document, STORAGE_FILE_NAME);
}

/** Round length the player picked last time; 90 s when nothing valid was saved. */
export function loadRoundMode(): RoundMode {
  if (cachedRoundMode) {
    return cachedRoundMode;
  }

  cachedRoundMode = DEFAULT_ROUND_MODE;

  try {
    const file = getStorageFile();

    if (file?.exists) {
      const parsed: unknown = JSON.parse(file.textSync());

      if (typeof parsed === 'object' && parsed !== null && 'roundMode' in parsed) {
        const { roundMode } = parsed;

        if (isRoundMode(roundMode)) {
          cachedRoundMode = roundMode;
        }
      }
    }
  } catch (error) {
    console.warn('[round-mode] failed to load', error);
  }

  return cachedRoundMode;
}

export function saveRoundMode(mode: RoundMode) {
  cachedRoundMode = mode;

  try {
    getStorageFile()?.write(JSON.stringify({ roundMode: mode }));
  } catch (error) {
    console.warn('[round-mode] failed to save', error);
  }
}

export function buildGameRoute(categoryIds: string[], mode: RoundMode, source: StartSource) {
  return {
    pathname: '/game' as const,
    params: { categories: categoryIds.join(','), autostart: mode, source },
  };
}
