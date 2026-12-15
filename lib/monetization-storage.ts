import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

const STORAGE_FILE_NAME = 'monetization-state.json';
const STORAGE_VERSION = 1;

export type PersistedAdSessionUnlocks = Record<string, { roundsRemaining: number }>;

export type PersistedMonetizationState = {
  passExpiresAt: number | null;
  lastRewardedAdAt: number | null;
  adSessionUnlocks: PersistedAdSessionUnlocks;
  rewardedAdsWatched: number;
  roundsPlayed: number;
  lastInterstitialAt: number | null;
  roundsPlayedAtLastInterstitial: number;
};

export const emptyMonetizationState: PersistedMonetizationState = {
  passExpiresAt: null,
  lastRewardedAdAt: null,
  adSessionUnlocks: {},
  rewardedAdsWatched: 0,
  roundsPlayed: 0,
  lastInterstitialAt: null,
  roundsPlayedAtLastInterstitial: 0,
};

function getStorageFile() {
  if (Platform.OS === 'web') {
    return null;
  }

  return new File(Paths.document, STORAGE_FILE_NAME);
}

function toTimestamp(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

function toCount(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

function toAdSessionUnlocks(value: unknown): PersistedAdSessionUnlocks {
  if (typeof value !== 'object' || value === null) {
    return {};
  }

  const unlocks: PersistedAdSessionUnlocks = {};

  Object.entries(value).forEach(([categoryId, unlock]) => {
    const roundsRemaining =
      typeof unlock === 'object' && unlock !== null && 'roundsRemaining' in unlock
        ? toCount(unlock.roundsRemaining)
        : 0;

    if (roundsRemaining > 0) {
      unlocks[categoryId] = { roundsRemaining };
    }
  });

  return unlocks;
}

/**
 * Read synchronously so the provider starts with the saved state on a cold start,
 * before any screen can show a paywall or let a cooldown slip through.
 */
export function loadMonetizationState(): PersistedMonetizationState {
  try {
    const file = getStorageFile();

    if (!file?.exists) {
      return emptyMonetizationState;
    }

    const parsed: unknown = JSON.parse(file.textSync());

    if (typeof parsed !== 'object' || parsed === null) {
      return emptyMonetizationState;
    }

    const data = parsed as Record<string, unknown>;

    return {
      passExpiresAt: toTimestamp(data.passExpiresAt),
      lastRewardedAdAt: toTimestamp(data.lastRewardedAdAt),
      adSessionUnlocks: toAdSessionUnlocks(data.adSessionUnlocks),
      rewardedAdsWatched: toCount(data.rewardedAdsWatched),
      roundsPlayed: toCount(data.roundsPlayed),
      lastInterstitialAt: toTimestamp(data.lastInterstitialAt),
      roundsPlayedAtLastInterstitial: toCount(data.roundsPlayedAtLastInterstitial),
    };
  } catch (error) {
    console.warn('[monetization] failed to load saved state', error);
    return emptyMonetizationState;
  }
}

export function saveMonetizationState(state: PersistedMonetizationState) {
  try {
    const file = getStorageFile();

    if (!file) {
      return;
    }

    file.write(JSON.stringify({ version: STORAGE_VERSION, ...state }));
  } catch (error) {
    console.warn('[monetization] failed to save state', error);
  }
}
