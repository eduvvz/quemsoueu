import { PermissionStatus, requestTrackingPermissionsAsync } from 'expo-tracking-transparency';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '@/lib/i18n';
import { getPostHogClient } from '@/lib/posthog';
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
      <Text style={styles.title}>{t('app.tracking.title')}</Text>
      <Text style={styles.body}>{t('app.tracking.body')}</Text>
      <Pressable
        accessibilityRole="button"
        disabled={isRequesting}
        onPress={() => void handleContinue()}
        style={({ pressed }) => [
          styles.button,
          (pressed || isRequesting) && styles.buttonPressed,
        ]}>
        <Text style={styles.buttonLabel}>{t('app.tracking.continue')}</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 30,
    elevation: 30,
    backgroundColor: '#111827',
  },
  content: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: '900',
    textAlign: 'center',
  },
  body: {
    color: 'rgba(255, 255, 255, 0.78)',
    fontSize: 16,
    lineHeight: 23,
    textAlign: 'center',
    maxWidth: 420,
  },
  button: {
    alignSelf: 'stretch',
    maxWidth: 420,
    width: '100%',
    minHeight: 56,
    marginTop: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 999,
    backgroundColor: '#FACC15',
  },
  buttonPressed: {
    opacity: 0.8,
  },
  buttonLabel: {
    color: '#111827',
    fontSize: 18,
    fontWeight: '900',
  },
});
