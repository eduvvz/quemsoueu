import Constants from 'expo-constants';
import PostHog from 'posthog-react-native';

import { getLocale } from '@/lib/i18n';

const apiKey = Constants.expoConfig?.extra?.posthogProjectToken as string | undefined;
const host = Constants.expoConfig?.extra?.posthogHost as string | undefined;
const isPostHogConfigured = Boolean(apiKey && apiKey !== 'phc_your_project_token_here');

if (__DEV__) {
  console.log('PostHog config:', {
    apiKey: apiKey ? 'SET' : 'NOT SET',
    host: host ? 'SET' : 'NOT SET',
    isConfigured: isPostHogConfigured,
  });
}

if (!isPostHogConfigured) {
  console.warn(
    'PostHog project token not configured. Analytics will be disabled. ' +
      'Set POSTHOG_PROJECT_TOKEN in your .env file to enable analytics.'
  );
}

let posthogClient: PostHog | null = null;

export function getPostHogClient() {
  if (!posthogClient) {
    posthogClient = new PostHog(apiKey || 'placeholder_key', {
      host,
      disabled: !isPostHogConfigured,
      captureAppLifecycleEvents: true,
      flushAt: 20,
      flushInterval: 10000,
      maxBatchSize: 100,
      maxQueueSize: 1000,
      preloadFeatureFlags: true,
      sendFeatureFlagEvent: true,
      featureFlagsRequestTimeoutMs: 10000,
      requestTimeout: 10000,
      fetchRetryCount: 3,
      fetchRetryDelay: 3000,
      // Also needs "Exception autocapture" on in the project's Error tracking settings:
      // the SDK turns these handlers off when remote config says autocaptureExceptions: false.
      errorTracking: {
        autocapture: {
          uncaughtExceptions: true,
          unhandledRejections: true,
          // Libraries log noise to console.error; handled errors are tracked explicitly.
          console: false,
        },
      },
      // Needs the native posthog-react-native-session-replay module, so it only
      // takes effect in a native build (dev client / EAS), not Expo Go or an OTA update.
      enableSessionReplay: true,
      sessionReplayConfig: {
        maskAllTextInputs: true,
        // Card art is public game content; masking it would leave the replays unreadable.
        maskAllImages: false,
        captureLog: true,
        captureNetworkTelemetry: true,
      },
    });

    posthogClient.debug(__DEV__);

    // The app's UI language (en / es / pt), on every event and on the person. This SDK
    // version doesn't apply survey translations, so each survey targets one language.
    const appLanguage = getLocale();
    void posthogClient.register({ app_language: appLanguage });
    posthogClient.setPersonProperties({ app_language: appLanguage });
  }

  return posthogClient;
}
