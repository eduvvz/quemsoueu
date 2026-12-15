import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

const STORAGE_FILE_NAME = 'onboarding.json';

type OnboardingState = {
  tutorialDone: boolean;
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

  cachedState = { tutorialDone: false };

  try {
    const file = getStorageFile();

    if (file?.exists) {
      const parsed: unknown = JSON.parse(file.textSync());

      if (typeof parsed === 'object' && parsed !== null && 'tutorialDone' in parsed) {
        cachedState.tutorialDone = parsed.tutorialDone === true;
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

export function markTutorialDone() {
  const state = loadState();

  if (state.tutorialDone) {
    return;
  }

  state.tutorialDone = true;

  try {
    getStorageFile()?.write(JSON.stringify(state));
  } catch (error) {
    console.warn('[onboarding] failed to save', error);
  }
}
