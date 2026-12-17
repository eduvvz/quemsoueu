import { PermissionStatus, requestTrackingPermissionsAsync } from 'expo-tracking-transparency';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GameButton } from '@/components/ui/GameButton';
import { GameText } from '@/components/ui/GameText';
import { t } from '@/lib/i18n';
import { getPostHogClient } from '@/lib/posthog';
import { theme } from '@/lib/theme';
import type { TrackingStatus } from '@/lib/tracking-permission';

type TrackingPrePromptProps = {
  visible: boolean;
  onDone: (status: TrackingStatus) => void;
};

export function toTrackingStatus(status: PermissionStatus): TrackingStatus {
  if (status === PermissionStatus.UNDETERMINED) {
    return 'undetermined';
  }

  return status === PermissionStatus.GRANTED ? 'granted' : 'denied';
}

/** Explains the system tracking prompt right before it appears, after the first round. */
export function TrackingPrePrompt({ visible, onDone }: TrackingPrePromptProps) {
  const insets = useSafeAreaInsets();
  const [isRequesting, setIsRequesting] = useState(false);

  useEffect(() => {
    if (visible) {
      getPostHogClient().capture('tracking_preprompt_shown');
    }
  }, [visible]);

  if (!visible) {
    return null;
  }

  async function handleContinue() {
    if (isRequesting) {
      return;
    }

    setIsRequesting(true);

    try {
      const response = await requestTrackingPermissionsAsync();
      const status = toTrackingStatus(response.status);
      getPostHogClient().capture('tracking_permission_result', { status });
      setIsRequesting(false);
      onDone(status);
    } catch (error) {
      console.warn('Tracking permission request failed', error);
      setIsRequesting(false);
      onDone('denied');
    }
  }

  return (
    <ScrollView
      style={styles.overlay}
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: insets.top + 24,
          paddingBottom: insets.bottom + 24,
          paddingLeft: insets.left + 32,
          paddingRight: insets.right + 32,
        },
      ]}>
      <GameText variant="title" style={styles.centered}>
        {t('app.tracking.title')}
      </GameText>
      <GameText tone="muted" style={[styles.centered, styles.body]}>
        {t('app.tracking.body')}
      </GameText>
      <GameButton
        label={t('app.tracking.continue')}
        disabled={isRequesting}
        onPress={() => void handleContinue()}
        style={styles.button}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 30,
    elevation: 30,
    backgroundColor: theme.colors.background,
  },
  content: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.space.lg,
  },
  centered: {
    textAlign: 'center',
  },
  body: {
    maxWidth: 420,
  },
  button: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 420,
    marginTop: theme.space.md,
  },
});
