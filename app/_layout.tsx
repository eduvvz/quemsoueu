import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import {
  getTrackingPermissionsAsync,
  PermissionStatus,
  requestTrackingPermissionsAsync,
} from 'expo-tracking-transparency';
import * as ScreenOrientation from 'expo-screen-orientation';
import { Stack, useGlobalSearchParams, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { AppState, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import {
  PostHogErrorBoundary,
  PostHogProvider,
  PostHogSurveyProvider,
  type SurveyAppearance,
} from 'posthog-react-native';

import { gatherAdsConsent, initializeGoogleMobileAds } from '@/lib/admob';
import { t } from '@/lib/i18n';
import { MonetizationProvider, useMonetization } from '@/lib/monetization';
import { getPostHogClient } from '@/lib/posthog';
import { RevenueCatProvider, useRevenueCat } from '@/lib/revenuecat';
import { reportRoundKilledInBackground } from '@/lib/round-tracking';

// Game colors for surveys. A survey's own appearance set in PostHog still wins.
const surveyAppearance: SurveyAppearance = {
  backgroundColor: '#111827',
  textColor: '#FFFFFF',
  borderColor: '#374151',
  submitButtonColor: '#FDD400',
  submitButtonTextColor: '#111827',
  ratingButtonColor: '#1F2937',
  ratingButtonActiveColor: '#FDD400',
  inputBackground: '#1F2937',
  inputTextColor: '#FFFFFF',
};

/** Shown when a render error escapes a screen. The boundary already sent the $exception. */
function ErrorFallback({ onRetry }: { onRetry: () => void }) {
  return (
    <View style={styles.loadingScreen}>
      <Text style={styles.loadingTitle}>{t('app.error.title')}</Text>
      <Text style={styles.loadingCopy}>{t('app.error.message')}</Text>
      <Pressable
        accessibilityRole="button"
        onPress={onRetry}
        style={({ pressed }) => [styles.retryButton, pressed && styles.retryButtonPressed]}>
        <Text style={styles.retryLabel}>{t('app.error.retry')}</Text>
      </Pressable>
    </View>
  );
}

function RevenueCatEntitlementBridge() {
  const { customerInfo, hasLifetimeAccess, lastPass24hPurchaseAt } = useRevenueCat();
  const {
    hasActivePass,
    isPremiumUser,
    premiumType,
    setLifetimeEntitlementActive,
    syncPass24hPurchaseFromStore,
  } = useMonetization();
  const isStoreStateKnown = customerInfo !== null;

  useEffect(() => {
    setLifetimeEntitlementActive(hasLifetimeAccess);
  }, [hasLifetimeAccess, setLifetimeEntitlementActive]);

  useEffect(() => {
    syncPass24hPurchaseFromStore(lastPass24hPurchaseAt);
  }, [lastPass24hPurchaseAt, syncPass24hPurchaseFromStore]);

  // Person properties, so premium players can be filtered in PostHog.
  useEffect(() => {
    if (!isStoreStateKnown) {
      return;
    }

    getPostHogClient().setPersonProperties({
      is_premium: isPremiumUser,
      premium_type: premiumType,
      has_active_pass: hasActivePass,
    });
  }, [hasActivePass, isPremiumUser, isStoreStateKnown, premiumType]);

  return null;
}

export default function RootLayout() {
  const pathname = usePathname();
  const params = useGlobalSearchParams();
  const previousPathname = useRef<string | undefined>(undefined);
  const [isBootstrapReady, setIsBootstrapReady] = useState(Platform.OS !== 'ios');
  const [errorBoundaryKey, setErrorBoundaryKey] = useState(0);

  useEffect(() => {
    let isCancelled = false;

    function waitForAppToBecomeActive() {
      if (AppState.currentState === 'active') {
        return Promise.resolve();
      }

      return new Promise<void>((resolve) => {
        const subscription = AppState.addEventListener('change', (nextState) => {
          if (nextState !== 'active') {
            return;
          }

          subscription.remove();
          resolve();
        });
      });
    }

    async function bootstrap() {
      void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);

      // Consent (Google UMP) is gathered inside initializeGoogleMobileAds, before the SDK starts.
      if (Platform.OS !== 'ios') {
        await initializeGoogleMobileAds();

        if (!isCancelled) {
          setIsBootstrapReady(true);
        }
        return;
      }

      await waitForAppToBecomeActive();

      // Google recommends the UMP consent form before the ATT prompt.
      await gatherAdsConsent();

      const currentPermission = await getTrackingPermissionsAsync();
      if (currentPermission.status === PermissionStatus.UNDETERMINED) {
        await requestTrackingPermissionsAsync();
      }

      await initializeGoogleMobileAds();

      if (!isCancelled) {
        setIsBootstrapReady(true);
      }
    }

    void bootstrap();

    return () => {
      isCancelled = true;
    };
  }, []);

  useEffect(() => {
    if (isBootstrapReady) {
      reportRoundKilledInBackground();
    }
  }, [isBootstrapReady]);

  useEffect(() => {
    if (!isBootstrapReady) {
      return;
    }

    if (previousPathname.current !== pathname) {
      getPostHogClient().screen(pathname, {
        previous_screen: previousPathname.current ?? null,
        ...params,
      });
      previousPathname.current = pathname;
    }
  }, [isBootstrapReady, pathname, params]);

  if (!isBootstrapReady) {
    return (
      <GestureHandlerRootView style={styles.root}>
        <View style={styles.loadingScreen}>
          <Text style={styles.loadingTitle}>Who Am I?</Text>
          <Text style={styles.loadingCopy}>Preparing personalized ads…</Text>
        </View>
      </GestureHandlerRootView>
    );
  }

  return (
    <GestureHandlerRootView style={styles.root}>
      <PostHogProvider
        client={getPostHogClient()}
        autocapture={{
          captureScreens: false,
          captureTouches: true,
          propsToCapture: ['testID'],
        }}>
        {/* A new key remounts the boundary and the app below it, clearing the error. */}
        <PostHogErrorBoundary
          key={errorBoundaryKey}
          fallback={<ErrorFallback onRetry={() => setErrorBoundaryKey((key) => key + 1)} />}>
          {/* Shows the PostHog surveys whose event trigger fires (see docs/tracking.md). */}
          <PostHogSurveyProvider
            defaultSurveyAppearance={surveyAppearance}
            androidKeyboardBehavior="padding">
            <BottomSheetModalProvider>
              <RevenueCatProvider>
                <MonetizationProvider>
                  <RevenueCatEntitlementBridge />
                  <Stack>
                    <Stack.Screen name="index" options={{ headerShown: false }} />
                    <Stack.Screen
                      name="categories"
                      options={{
                        headerShown: false,
                        title: t('app.navigation.categories'),
                      }}
                    />
                    <Stack.Screen name="game" options={{ headerShown: false }} />
                  </Stack>
                  <StatusBar style="light" />
                </MonetizationProvider>
              </RevenueCatProvider>
            </BottomSheetModalProvider>
          </PostHogSurveyProvider>
        </PostHogErrorBoundary>
      </PostHogProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  loadingScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    backgroundColor: '#111827',
    paddingHorizontal: 24,
  },
  loadingTitle: {
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: '900',
  },
  loadingCopy: {
    color: 'rgba(255, 255, 255, 0.72)',
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
  },
  retryButton: {
    marginTop: 12,
    borderRadius: 999,
    backgroundColor: '#FDD400',
    paddingHorizontal: 28,
    paddingVertical: 14,
  },
  retryButtonPressed: {
    opacity: 0.8,
  },
  retryLabel: {
    color: '#111827',
    fontSize: 16,
    fontWeight: '900',
  },
});
