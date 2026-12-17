import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import {
  Rubik_500Medium,
  Rubik_700Bold,
  Rubik_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/rubik';
import * as ScreenOrientation from 'expo-screen-orientation';
import { Stack, useGlobalSearchParams, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import {
  PostHogErrorBoundary,
  PostHogProvider,
  PostHogSurveyProvider,
  type SurveyAppearance,
} from 'posthog-react-native';

import { GameButton } from '@/components/ui/GameButton';
import { GameText } from '@/components/ui/GameText';
import { initializeGoogleMobileAds } from '@/lib/admob';
import { gameFeedback } from '@/lib/game-feedback';
import { t } from '@/lib/i18n';
import { MonetizationProvider, useMonetization } from '@/lib/monetization';
import { getPostHogClient } from '@/lib/posthog';
import { RevenueCatProvider, useRevenueCat } from '@/lib/revenuecat';
import { reportRoundKilledInBackground } from '@/lib/round-tracking';
import { shouldHideSplash } from '@/lib/splash';
import { theme } from '@/lib/theme';

// Keeps the native splash up until the fonts are ready (see RootLayout).
SplashScreen.preventAutoHideAsync().catch(() => {});

// Game colors for surveys. A survey's own appearance set in PostHog still wins.
const surveyAppearance: SurveyAppearance = {
  backgroundColor: theme.colors.background,
  textColor: theme.colors.text,
  borderColor: theme.colors.surfaceRaised,
  submitButtonColor: theme.colors.accent,
  submitButtonTextColor: theme.colors.onAccent,
  ratingButtonColor: theme.colors.surface,
  ratingButtonActiveColor: theme.colors.accent,
  inputBackground: theme.colors.surface,
  inputTextColor: theme.colors.text,
};

/** Shown when a render error escapes a screen. The boundary already sent the $exception. */
function ErrorFallback({ onRetry }: { onRetry: () => void }) {
  return (
    <View style={styles.errorScreen}>
      <GameText variant="title" style={styles.centered}>
        {t('app.error.title')}
      </GameText>
      <GameText tone="muted" style={styles.centered}>
        {t('app.error.message')}
      </GameText>
      <GameButton label={t('app.error.retry')} onPress={onRetry} style={styles.retryButton} />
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
  const [errorBoundaryKey, setErrorBoundaryKey] = useState(0);
  const [fontsLoaded, fontError] = useFonts({ Rubik_500Medium, Rubik_700Bold, Rubik_800ExtraBold });
  const isReady = shouldHideSplash(fontsLoaded, fontError);

  useEffect(() => {
    if (!isReady) {
      return;
    }

    if (fontError) {
      console.warn('[fonts] Rubik failed to load; using the system font', fontError);
    }

    SplashScreen.hideAsync().catch(() => {});
  }, [fontError, isReady]);

  useEffect(() => {
    void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
    // Gathers Google UMP consent first (lib/admob), then starts the SDK. The tracking
    // permission (ATT) is asked after the first round (app/game.tsx), so UMP still comes
    // before ATT as Google recommends; ads read the ATT status per request.
    void initializeGoogleMobileAds();
    // Load the game sounds early so the first 3-2-1 beep of the first round is not silent.
    void gameFeedback.prepare();
  }, []);

  useEffect(() => {
    reportRoundKilledInBackground();
  }, []);

  useEffect(() => {
    if (previousPathname.current !== pathname) {
      getPostHogClient().screen(pathname, {
        previous_screen: previousPathname.current ?? null,
        ...params,
      });
      previousPathname.current = pathname;
    }
  }, [pathname, params]);

  if (!isReady) {
    return null;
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
  errorScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.space.md,
    backgroundColor: theme.colors.background,
    paddingHorizontal: theme.space.xl,
  },
  centered: {
    textAlign: 'center',
  },
  retryButton: {
    marginTop: theme.space.md,
  },
});
