import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

import { getPostHogClient } from '@/lib/posthog';

// A round in progress when the app went to the background. If iOS kills the app
// there, nothing runs; the next launch reports it as abandoned from this snapshot.
const SNAPSHOT_FILE_NAME = 'round-in-background.json';

export type RoundSnapshot = Record<string, string | number | boolean | string[] | null>;

let roundsStartedThisSession = 0;

/** 1-based index of the round in this app session (process lifetime). */
export function nextRoundIndexInSession() {
  roundsStartedThisSession += 1;
  return roundsStartedThisSession;
}

function getSnapshotFile() {
  if (Platform.OS === 'web') {
    return null;
  }

  return new File(Paths.document, SNAPSHOT_FILE_NAME);
}

export function saveBackgroundRoundSnapshot(snapshot: RoundSnapshot) {
  try {
    getSnapshotFile()?.write(JSON.stringify(snapshot));
  } catch (error) {
    console.warn('[round-tracking] failed to save snapshot', error);
  }
}

export function clearBackgroundRoundSnapshot() {
  try {
    const file = getSnapshotFile();

    if (file?.exists) {
      file.delete();
    }
  } catch (error) {
    console.warn('[round-tracking] failed to clear snapshot', error);
  }
}

/** Call once per launch: reports a round the OS killed while it was in the background. */
export function reportRoundKilledInBackground() {
  try {
    const file = getSnapshotFile();

    if (!file?.exists) {
      return;
    }

    const snapshot: unknown = JSON.parse(file.textSync());
    file.delete();

    if (typeof snapshot !== 'object' || snapshot === null) {
      return;
    }

    getPostHogClient().capture('round_abandoned', {
      ...(snapshot as RoundSnapshot),
      reason: 'app_closed_in_background',
    });
  } catch (error) {
    console.warn('[round-tracking] failed to report snapshot', error);
  }
}
