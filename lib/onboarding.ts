import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

const STORAGE_FILE_NAME = 'onboarding.json';

// Bump when the in-game gesture changes, so players who learned the old one get a refresher.
const CURRENT_GESTURE_VERSION = 2;

type OnboardingState = {
  tutorialDone: boolean;
  gestureVersion: number;
};

let cachedState: OnboardingState | null = null;

function getStorageFile() {
  if (Platform.OS === 'web') {
    return null;
  }

  return new File(Paths.document, STORAGE_FILE_NAME);
}

function loadState(): OnboardingState {
  if (cachedState) {
    return cachedState;
  }

  cachedState = { tutorialDone: false, gestureVersion: 1 };

  try {
    const file = getStorageFile();

    if (file?.exists) {
      const parsed: unknown = JSON.parse(file.textSync());

      if (typeof parsed === 'object' && parsed !== null) {
        if ('tutorialDone' in parsed) {
          cachedState.tutorialDone = parsed.tutorialDone === true;
        }

        if ('gestureVersion' in parsed && typeof parsed.gestureVersion === 'number') {
          cachedState.gestureVersion = parsed.gestureVersion;
        }
      }
    }
  } catch (error) {
    console.warn('[onboarding] failed to load', error);
  }

  return cachedState;
}

/** First-run tutorial (gesture intro + practice round) was completed or skipped. */
export function isTutorialDone() {
  return loadState().tutorialDone;
}

function saveState(state: OnboardingState) {
  try {
    getStorageFile()?.write(JSON.stringify(state));
  } catch (error) {
    console.warn('[onboarding] failed to save', error);
  }
}

export function markTutorialDone() {
  const state = loadState();

  if (state.tutorialDone && state.gestureVersion >= CURRENT_GESTURE_VERSION) {
    return;
  }

  state.tutorialDone = true;
  state.gestureVersion = CURRENT_GESTURE_VERSION;
  saveState(state);
}

/** The saved gesture is older than the current one (also true for new players and veterans). */
export function needsGestureRefresher() {
  return loadState().gestureVersion < CURRENT_GESTURE_VERSION;
}

export function markGestureLearned() {
  const state = loadState();

  if (state.gestureVersion >= CURRENT_GESTURE_VERSION) {
    return;
  }

  state.gestureVersion = CURRENT_GESTURE_VERSION;
  saveState(state);
}
