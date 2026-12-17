import { Accelerometer, DeviceMotion, DeviceMotionOrientation } from 'expo-sensors';
import { useKeepAwake } from 'expo-keep-awake';
import * as ScreenOrientation from 'expo-screen-orientation';
import { getTrackingPermissionsAsync } from 'expo-tracking-transparency';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import {
  Animated,
  AppState,
  Dimensions,
  Easing,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FirstRunTutorial } from '@/components/FirstRunTutorial';
import { PremiumOfferModal } from '@/components/PremiumOfferModal';
import { toTrackingStatus, TrackingPrePrompt } from '@/components/TrackingPrePrompt';
import { showInterstitialAdBetweenRounds } from '@/lib/admob';
import { buildDeck, markCardSeen } from '@/lib/card-history';
import { getCategoryItems } from '@/lib/category-items';
import { gameFeedback } from '@/lib/game-feedback';
import { t } from '@/lib/i18n';
import { useMonetization } from '@/lib/monetization';
import {
  isTutorialDone,
  markGestureLearned,
  markTutorialDone,
  needsGestureRefresher,
} from '@/lib/onboarding';
import {
  clearBackgroundRoundSnapshot,
  nextRoundIndexInSession,
  RoundSnapshot,
  saveBackgroundRoundSnapshot,
} from '@/lib/round-tracking';
import { getPostHogClient } from '@/lib/posthog';
import { useRevenueCat } from '@/lib/revenuecat';
import { shouldOfferTrackingPrompt } from '@/lib/tracking-permission';
import { armTilt, INITIAL_TILT_STATE, readTilt, type TiltState } from '@/lib/tilt';

// ATT is offered at most once per app process, even if the game screen remounts.
let trackingOfferedThisSession = false;

const TIME_MODES = {
  quick: 60,
  normal: 90,
  party: 120,
} as const;
const DEVICE_MOTION_UPDATE_MS = 100;
const ACCELEROMETER_UPDATE_MS = 70;
const PORTRAIT_STABILITY_MS = 300;
const LANDSCAPE_STABILITY_MS = 120;
const FINAL_COUNTDOWN_SECONDS = 10;
const URGENT_COUNTDOWN_SECONDS = 5;
const RESUME_COUNTDOWN_SECONDS = 3;
// The quick gesture hint only shows while the player is still learning.
const QUICK_HINT_MAX_ROUNDS = 3;
// The gesture hint stays up through the 3-2-1 and this long into live play, so it is
// still readable when the first card appears.
const GESTURE_HINT_LINGER_MS = 1500;
// Easy, universally known cards for the first-run practice round.
const PRACTICE_ITEM_IDS = ['animals_1', 'food_1', 'countries_1', 'animals_2'];
const PRACTICE_CATEGORY_IDS = ['animals', 'food', 'countries'];
const CONFETTI_PARTICLE_COUNT = 56;
const CONFETTI_COLORS = ['#FACC15', '#22C55E', '#38BDF8', '#A855F7', '#F97316', '#EC4899'];

type FeedbackTone = 'pass' | 'correct' | null;

type DevicePosture = 'portrait' | 'landscape' | 'unknown';
type TimeMode = keyof typeof TIME_MODES;
type RoundEndAction = 'restart' | 'new_match';
// How the player got into the round, for round_started / game_completed.
type RoundSource = 'categories' | 'quick_start' | 'new_match' | 'restart';
type ActiveRound = {
  index: number;
  source: RoundSource;
};

type ConfettiParticle = {
  color: string;
  delay: number;
  driftX: number;
  fallDistance: number;
  left: number;
  rotation: number;
  size: number;
  top: number;
};

const rotateDeviceWarningImage = require('../assets/images/rotate-device-warning.png');

function getDevicePosture(orientation: DeviceMotionOrientation): DevicePosture {
  if (
    orientation === DeviceMotionOrientation.LeftLandscape ||
    orientation === DeviceMotionOrientation.RightLandscape
  ) {
    return 'landscape';
  }

  if (
    orientation === DeviceMotionOrientation.Portrait ||
    orientation === DeviceMotionOrientation.UpsideDown
  ) {
    return 'portrait';
  }

  return 'unknown';
}

function getScreenOrientationFromDeviceMotion(
  orientation: DeviceMotionOrientation
): ScreenOrientation.Orientation {
  switch (orientation) {
    case DeviceMotionOrientation.LeftLandscape:
      return ScreenOrientation.Orientation.LANDSCAPE_LEFT;
    case DeviceMotionOrientation.RightLandscape:
      return ScreenOrientation.Orientation.LANDSCAPE_RIGHT;
    case DeviceMotionOrientation.UpsideDown:
      return ScreenOrientation.Orientation.PORTRAIT_DOWN;
    case DeviceMotionOrientation.Portrait:
    default:
      return ScreenOrientation.Orientation.PORTRAIT_UP;
  }
}

function toRoundSource(value: string | undefined): RoundSource {
  return value === 'quick_start' || value === 'new_match' ? value : 'categories';
}

function isTimeMode(value: string | undefined): value is TimeMode {
  return value !== undefined && value in TIME_MODES;
}

const practiceItems = getCategoryItems(PRACTICE_CATEGORY_IDS)
  .filter((item) => PRACTICE_ITEM_IDS.includes(item.id))
  .sort((first, second) => PRACTICE_ITEM_IDS.indexOf(first.id) - PRACTICE_ITEM_IDS.indexOf(second.id));

function formatTime(totalSeconds: number) {
  const minutes = Math.floor(totalSeconds / 60)
    .toString()
    .padStart(2, '0');
  const seconds = (totalSeconds % 60).toString().padStart(2, '0');

  return `${minutes}:${seconds}`;
}

function createConfettiParticles(screenWidth: number, screenHeight: number): ConfettiParticle[] {
  const spreadWidth = Math.max(screenWidth - 32, 280);
  const fallDistance = Math.max(screenHeight * 0.68, 420);

  return Array.from({ length: CONFETTI_PARTICLE_COUNT }, (_, index) => {
    const ratio = index / (CONFETTI_PARTICLE_COUNT - 1);
    const wave = Math.sin(index * 12.9898) * 43758.5453;
    const randomish = wave - Math.floor(wave);
    const left = 16 + ratio * spreadWidth + (randomish - 0.5) * 18;
    const driftDirection = index % 2 === 0 ? 1 : -1;

    return {
      color: CONFETTI_COLORS[index % CONFETTI_COLORS.length],
      delay: (index % 14) * 42,
      driftX: driftDirection * (28 + randomish * 74),
      fallDistance: fallDistance + randomish * 120,
      left,
      rotation: 180 + randomish * 540,
      size: 7 + (index % 5) * 2,
      top: -26 - (index % 4) * 12,
    };
  });
}

export default function GameScreen() {
  const insets = useSafeAreaInsets();
  const screenWidth = Dimensions.get('window').width;
  const screenHeight = Dimensions.get('window').height;
  const params = useLocalSearchParams<{
    categories?: string;
    autostart?: string;
    source?: string;
  }>();
  const {
    adCooldownRemainingMs,
    canWatchRewardedAd,
    markInterstitialShown,
    markPostRoundPaywallShown,
    markRoundCompleted,
    roundsPlayed,
    shouldShowInterstitialAd,
    shouldShowPostRoundPaywall,
    trackMonetizationEvent,
    unlock24hPass,
  } = useMonetization();
  const {
    errorMessage: revenueCatError,
    isLoading: isPurchaseLoading,
    lifetimePriceString,
    openCustomerCenter,
    pass24hPriceString,
    presentPaywallIfNeeded,
    purchaseConsumable,
    purchaseLifetime,
    restorePurchases,
  } = useRevenueCat();
  const [devicePosture, setDevicePosture] = useState<DevicePosture>('unknown');
  const [isPostRoundPaywallOpen, setIsPostRoundPaywallOpen] = useState(false);
  const [isConfettiVisible, setIsConfettiVisible] = useState(false);
  const [isBetweenRoundsAdLoading, setIsBetweenRoundsAdLoading] = useState(false);
  const [selectedTimeMode, setSelectedTimeMode] = useState<TimeMode>('normal');
  const [isRoundActive, setIsRoundActive] = useState(false);
  const [isTutorialVisible, setIsTutorialVisible] = useState(false);
  const [isFirstRunIntroVisible, setIsFirstRunIntroVisible] = useState(false);
  // Untimed, unscored round with easy cards right after the first-run intro.
  const [isPracticeRound, setIsPracticeRound] = useState(false);
  const [resumeCountdown, setResumeCountdown] = useState<number | null>(null);
  const [isAppActive, setIsAppActive] = useState(AppState.currentState !== 'background');
  const isLandscape = devicePosture === 'landscape';
  const isCompactPortrait = !isLandscape && screenWidth < 390;
  const totalTimeInSeconds = TIME_MODES[selectedTimeMode];
  const selectedCategoryIds = useMemo(
    () => (params.categories ? params.categories.split(',').filter(Boolean) : []),
    [params.categories]
  );
  const [roundSeed, setRoundSeed] = useState(0);
  const items = useMemo(() => {
    const shuffleKey = roundSeed;
    void shuffleKey;

    if (isPracticeRound) {
      return practiceItems;
    }

    const resolvedItems = getCategoryItems(selectedCategoryIds);
    const seenNames = new Set<string>();
    const uniqueItems = [...resolvedItems]
      .sort((first, second) => first.order - second.order)
      .filter((item) => {
        const normalizedName = t(item.nameKey).trim().toLocaleLowerCase();

        if (seenNames.has(normalizedName)) {
          return false;
        }

        seenNames.add(normalizedName);
        return true;
      });

    // Unseen cards first, persisted per category (see lib/card-history).
    return buildDeck(uniqueItems);
  }, [isPracticeRound, roundSeed, selectedCategoryIds]);

  const [timeLeft, setTimeLeft] = useState<number>(totalTimeInSeconds);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [passes, setPasses] = useState(0);
  const [correctItems, setCorrectItems] = useState<string[]>([]);
  const [missedItems, setMissedItems] = useState<string[]>([]);
  const [feedbackTone, setFeedbackTone] = useState<FeedbackTone>(null);

  const flashOpacity = useRef(new Animated.Value(0)).current;
  const contentScale = useRef(new Animated.Value(1)).current;
  const contentTranslateY = useRef(new Animated.Value(0)).current;
  const itemOpacity = useRef(new Animated.Value(1)).current;
  const itemTranslateX = useRef(new Animated.Value(0)).current;
  const pointOpacity = useRef(new Animated.Value(0)).current;
  const pointTranslateY = useRef(new Animated.Value(10)).current;
  const tutorialOpacity = useRef(new Animated.Value(0)).current;
  const confettiProgress = useRef(
    Array.from({ length: CONFETTI_PARTICLE_COUNT }, () => new Animated.Value(0))
  ).current;
  const tiltStateRef = useRef<TiltState>(INITIAL_TILT_STATE);
  const orientationRef = useRef(ScreenOrientation.Orientation.PORTRAIT_UP);
  const devicePostureRef = useRef<DevicePosture>(devicePosture);
  const postureCandidateRef = useRef<DevicePosture | null>(null);
  const postureCandidateSinceRef = useRef(0);
  const recordedFinishedRoundSeedRef = useRef<number | null>(null);
  const celebratedFinishedRoundSeedRef = useRef<number | null>(null);
  // At most one interruption (post-round paywall or interstitial) per between-rounds
  // break: that's when the group passes the phone along.
  const didInterruptThisBreakRef = useRef(false);
  const postRoundPaywallTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const trackingOfferTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isPostRoundPaywallOpenRef = useRef(false);
  isPostRoundPaywallOpenRef.current = isPostRoundPaywallOpen;
  const [isTrackingPrePromptVisible, setIsTrackingPrePromptVisible] = useState(false);
  const wasPausedDuringRoundRef = useRef(false);

  const hasItems = items.length > 0;
  const isFinished = timeLeft === 0;
  const currentItem = hasItems ? items[currentIndex] : undefined;
  const isFeedbackActive = feedbackTone !== null;
  const isOrientationBlocked = isRoundActive && !isLandscape && !isFinished;
  // Phone locked, call, Control Center, app switcher: the round must not keep running.
  const isAppPaused = isRoundActive && !isAppActive && !isFinished;
  const isResumeCountingDown = resumeCountdown !== null;
  // Cards on screen and the timer running: the only state without the × button.
  const isRoundLive =
    isRoundActive && !isFinished && !isResumeCountingDown && !isOrientationBlocked && !isAppPaused;
  const feedbackColor = feedbackTone === 'correct' ? '#22C55E' : '#EF4444';
  const progressText = hasItems ? `${currentIndex + 1}/${items.length}` : '--';
  const timerProgress = timeLeft / totalTimeInSeconds;
  const isFinalCountdown = isRoundActive && timeLeft <= FINAL_COUNTDOWN_SECONDS && !isFinished;
  const isUrgentCountdown = isRoundActive && timeLeft <= URGENT_COUNTDOWN_SECONDS && !isFinished;
  const confettiParticles = useMemo(
    () => createConfettiParticles(screenWidth, screenHeight),
    [screenHeight, screenWidth]
  );
  const playRoundCompleteCelebration = useCallback(() => {
    confettiProgress.forEach((progress) => {
      progress.stopAnimation();
      progress.setValue(0);
    });

    setIsConfettiVisible(true);
    gameFeedback.end();

    Animated.stagger(
      18,
      confettiProgress.map((progress, index) =>
        Animated.sequence([
          Animated.delay(confettiParticles[index]?.delay ?? 0),
          Animated.timing(progress, {
            toValue: 1,
            duration: 1150 + (index % 6) * 120,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
        ])
      )
    ).start(() => setIsConfettiVisible(false));
  }, [confettiParticles, confettiProgress]);
  const isFinishedRef = useRef(isFinished);
  const isFeedbackActiveRef = useRef(isFeedbackActive);
  const hasItemsRef = useRef(hasItems);
  const handlePassRef = useRef<() => void>(() => {});
  const handleCorrectRef = useRef<() => void>(() => {});
  const startRoundRef = useRef<(timeMode: TimeMode) => void>(() => {});
  const didAutostartRef = useRef(false);
  // Round analytics: exactly one round_started, then game_completed or round_abandoned.
  const roundSourceRef = useRef<RoundSource>(toRoundSource(params.source));
  const pendingRoundStartRef = useRef(false);
  const activeRoundRef = useRef<ActiveRound | null>(null);
  const roundStatsRef = useRef<RoundSnapshot>({});
  const wasRoundPausedRef = useRef(false);

  useEffect(() => {
    // Already prepared at app start (app/_layout.tsx); idempotent.
    void gameFeedback.prepare();

    return () => {
      // Keep the players loaded so the next round's first 3-2-1 beep is not silent.
      gameFeedback.stopAll();
    };
  }, []);

  // The round always starts right away; there is no time-mode picker.
  useEffect(() => {
    if (didAutostartRef.current) {
      return;
    }

    didAutostartRef.current = true;
    startRoundRef.current(isTimeMode(params.autostart) ? params.autostart : 'normal');
  }, [params.autostart]);

  if (activeRoundRef.current) {
    roundStatsRef.current = {
      time_mode: selectedTimeMode,
      category_ids: selectedCategoryIds,
      category_count: selectedCategoryIds.length,
      score,
      passes,
      cards_answered: score + passes,
      seconds_played: TIME_MODES[selectedTimeMode] - timeLeft,
      round_index_in_session: activeRoundRef.current.index,
      source: activeRoundRef.current.source,
    };
  }

  // round_started fires when cards are actually on screen: after the 3-2-1 countdown,
  // in landscape, never for the practice round.
  useEffect(() => {
    if (
      !pendingRoundStartRef.current ||
      !isRoundActive ||
      isFinished ||
      isResumeCountingDown ||
      isOrientationBlocked ||
      isAppPaused ||
      isPracticeRound ||
      isFirstRunIntroVisible
    ) {
      return;
    }

    pendingRoundStartRef.current = false;
    wasRoundPausedRef.current = false;
    const index = nextRoundIndexInSession();
    activeRoundRef.current = { index, source: roundSourceRef.current };
    roundStatsRef.current = {
      time_mode: selectedTimeMode,
      category_ids: selectedCategoryIds,
      category_count: selectedCategoryIds.length,
      score: 0,
      passes: 0,
      cards_answered: 0,
      seconds_played: 0,
      round_index_in_session: index,
      source: roundSourceRef.current,
    };
    getPostHogClient().capture('round_started', {
      time_mode: selectedTimeMode,
      category_ids: selectedCategoryIds,
      category_count: selectedCategoryIds.length,
      round_index_in_session: index,
      source: roundSourceRef.current,
      rounds_played_total: roundsPlayed,
    });
  }, [
    isAppPaused,
    isFinished,
    isFirstRunIntroVisible,
    isOrientationBlocked,
    isPracticeRound,
    isResumeCountingDown,
    isRoundActive,
    roundsPlayed,
    selectedCategoryIds,
    selectedTimeMode,
  ]);

  // round_paused: why rounds stall (phone turned upright, app left).
  useEffect(() => {
    const isPaused = Boolean(activeRoundRef.current) && (isOrientationBlocked || isAppPaused);

    if (isPaused && !wasRoundPausedRef.current) {
      getPostHogClient().capture('round_paused', {
        ...roundStatsRef.current,
        reason: isAppPaused ? 'app_background' : 'orientation',
      });
    }

    wasRoundPausedRef.current = isPaused;
  }, [isAppPaused, isOrientationBlocked]);

  // Leaving the game screen (back gesture) in the middle of a round.
  useEffect(() => {
    return () => {
      if (!activeRoundRef.current || isFinishedRef.current) {
        return;
      }

      getPostHogClient().capture('round_abandoned', {
        ...roundStatsRef.current,
        reason: 'left_game',
      });
      activeRoundRef.current = null;
      clearBackgroundRoundSnapshot();
    };
  }, []);

  // Nobody touches the screen while the phone is on the forehead, so the OS auto-lock
  // (30s by default on iOS) would end every round. Released when leaving this screen.
  useKeepAwake('game-screen');

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      setIsAppActive(nextState === 'active');

      // If the OS kills the app while it's in the background, the next launch reports
      // the round as abandoned from this snapshot (lib/round-tracking).
      if (nextState === 'background' && activeRoundRef.current && !isFinishedRef.current) {
        saveBackgroundRoundSnapshot(roundStatsRef.current);
      } else if (nextState === 'active') {
        clearBackgroundRoundSnapshot();
      }
    });

    return () => {
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    // On Android, DEFAULT honors the system auto-rotate toggle: with it off the screen never
    // turns, DeviceMotion (which reads the display rotation there) never reports landscape,
    // and the round can't start. ALL maps to FULL_SENSOR, which rotates regardless.
    void ScreenOrientation.lockAsync(
      Platform.OS === 'android'
        ? ScreenOrientation.OrientationLock.ALL
        : ScreenOrientation.OrientationLock.DEFAULT
    );
    void ScreenOrientation.getOrientationAsync().then((orientation) => {
      orientationRef.current = orientation;
    });

    const orientationSubscription = ScreenOrientation.addOrientationChangeListener((event) => {
      orientationRef.current = event.orientationInfo.orientation;
    });

    return () => {
      ScreenOrientation.removeOrientationChangeListener(orientationSubscription);
      void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
    };
  }, []);

  useEffect(() => {
    isFinishedRef.current = isFinished;
  }, [isFinished]);

  useEffect(() => {
    isFeedbackActiveRef.current = isFeedbackActive;
  }, [isFeedbackActive]);

  useEffect(() => {
    hasItemsRef.current = hasItems;
  }, [hasItems]);

  useEffect(() => {
    devicePostureRef.current = devicePosture;
  }, [devicePosture]);

  useEffect(() => {
    if (!isRoundActive || isFinished) {
      wasPausedDuringRoundRef.current = false;
      setResumeCountdown(null);
      return;
    }

    if (isOrientationBlocked || isAppPaused) {
      wasPausedDuringRoundRef.current = true;
      setResumeCountdown(null);
      return;
    }

    if (wasPausedDuringRoundRef.current && resumeCountdown === null) {
      wasPausedDuringRoundRef.current = false;
      setResumeCountdown(RESUME_COUNTDOWN_SECONDS);
      gameFeedback.countdown();
    }
  }, [isAppPaused, isFinished, isOrientationBlocked, isRoundActive, resumeCountdown]);

  useEffect(() => {
    if (resumeCountdown === null) {
      return;
    }

    const timer = setTimeout(() => {
      setResumeCountdown((current) => {
        if (current === null || current <= 1) {
          return null;
        }

        gameFeedback.countdown();
        return current - 1;
      });
    }, 1000);

    return () => clearTimeout(timer);
  }, [resumeCountdown]);

  useEffect(() => {
    if (isRoundActive) {
      return;
    }

    setTimeLeft(totalTimeInSeconds);
  }, [isRoundActive, totalTimeInSeconds]);

  useEffect(() => {
    if (!isRoundActive || !isFinished || recordedFinishedRoundSeedRef.current === roundSeed) {
      return;
    }

    recordedFinishedRoundSeedRef.current = roundSeed;

    if (currentItem) {
      markCardSeen(currentItem);
    }

    if (celebratedFinishedRoundSeedRef.current !== roundSeed) {
      celebratedFinishedRoundSeedRef.current = roundSeed;
      playRoundCompleteCelebration();
    }

    const completedRounds = markRoundCompleted(selectedCategoryIds);
    const activeRound = activeRoundRef.current;
    activeRoundRef.current = null;
    clearBackgroundRoundSnapshot();
    getPostHogClient().capture('game_completed', {
      score,
      passes,
      cards_answered: score + passes,
      time_mode: selectedTimeMode,
      category_ids: selectedCategoryIds,
      category_count: selectedCategoryIds.length,
      round_index_in_session: activeRound?.index ?? null,
      source: activeRound?.source ?? null,
      rounds_played_total: completedRounds,
      $set: { rounds_played_total: completedRounds },
      $set_once: { first_round_completed_at: new Date().toISOString() },
    });

    if (!didInterruptThisBreakRef.current && shouldShowPostRoundPaywall(completedRounds)) {
      didInterruptThisBreakRef.current = true;
      postRoundPaywallTimerRef.current = setTimeout(() => {
        postRoundPaywallTimerRef.current = null;
        markPostRoundPaywallShown();
        trackMonetizationEvent('paywall_viewed', {
          trigger: 'post_round',
          rounds_played: completedRounds,
        });
        setIsPostRoundPaywallOpen(true);
      }, 1300);
    }

    // After the paywall's 1300 ms: ask for tracking only if no paywall took this break.
    if (trackingOfferTimerRef.current) {
      clearTimeout(trackingOfferTimerRef.current);
    }
    trackingOfferTimerRef.current = setTimeout(() => {
      trackingOfferTimerRef.current = null;
      void getTrackingPermissionsAsync()
        .then((permission) => {
          const shouldOffer = shouldOfferTrackingPrompt({
            platform: Platform.OS,
            status: toTrackingStatus(permission.status),
            completedRounds,
            alreadyOfferedThisSession: trackingOfferedThisSession,
            isPracticeRound,
            isPaywallOpen: isPostRoundPaywallOpenRef.current || didInterruptThisBreakRef.current,
          });

          if (shouldOffer) {
            trackingOfferedThisSession = true;
            setIsTrackingPrePromptVisible(true);
          }
        })
        .catch((error) => console.warn('Could not read tracking permission', error));
    }, 1500);
  }, [
    currentItem,
    isFinished,
    isPracticeRound,
    isRoundActive,
    markPostRoundPaywallShown,
    markRoundCompleted,
    passes,
    playRoundCompleteCelebration,
    roundSeed,
    score,
    selectedCategoryIds,
    selectedTimeMode,
    shouldShowPostRoundPaywall,
    trackMonetizationEvent,
  ]);

  useEffect(() => {
    tiltStateRef.current = INITIAL_TILT_STATE;
  }, [roundSeed]);

  // A tilt held during the 3-2-1 must not fire the moment play starts: re-arm from neutral.
  const wasResumeCountingDownRef = useRef(isResumeCountingDown);
  useEffect(() => {
    if (wasResumeCountingDownRef.current && !isResumeCountingDown) {
      tiltStateRef.current = INITIAL_TILT_STATE;
    }

    wasResumeCountingDownRef.current = isResumeCountingDown;
  }, [isResumeCountingDown]);

  // The gesture hint lingers through the countdown and a moment into live play, then fades.
  useEffect(() => {
    if (!isTutorialVisible) {
      return;
    }

    if (!isRoundActive || isFinished) {
      tutorialOpacity.stopAnimation();
      tutorialOpacity.setValue(0);
      setIsTutorialVisible(false);
      return;
    }

    if (!isRoundLive) {
      return;
    }

    const timer = setTimeout(() => {
      Animated.timing(tutorialOpacity, {
        toValue: 0,
        duration: 220,
        easing: Easing.inOut(Easing.quad),
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) {
          setIsTutorialVisible(false);
        }
      });
    }, GESTURE_HINT_LINGER_MS);

    return () => clearTimeout(timer);
  }, [isFinished, isRoundActive, isRoundLive, isTutorialVisible, tutorialOpacity]);

  useEffect(() => {
    return () => {
      if (postRoundPaywallTimerRef.current) {
        clearTimeout(postRoundPaywallTimerRef.current);
      }
      if (trackingOfferTimerRef.current) {
        clearTimeout(trackingOfferTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    itemOpacity.setValue(0);
    itemTranslateX.setValue(18);

    Animated.parallel([
      Animated.timing(itemOpacity, {
        toValue: 1,
        duration: 150,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(itemTranslateX, {
        toValue: 0,
        duration: 150,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [currentIndex, itemOpacity, itemTranslateX, roundSeed]);

  useEffect(() => {
    if (
      !isRoundActive ||
      isFinished ||
      !isLandscape ||
      isResumeCountingDown ||
      isAppPaused ||
      isPracticeRound
    ) {
      return;
    }

    const timer = setInterval(() => {
      setTimeLeft((current) => {
        if (current <= 1) {
          clearInterval(timer);
          return 0;
        }

        return current - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [isAppPaused, isFinished, isLandscape, isPracticeRound, isResumeCountingDown, isRoundActive]);

  useEffect(() => {
    if (!isRoundActive || isFinished || !isLandscape || !isFinalCountdown) {
      return;
    }

    gameFeedback.tick(isUrgentCountdown);
  }, [isFinalCountdown, isFinished, isLandscape, isRoundActive, isUrgentCountdown, timeLeft]);

  useEffect(() => {
    if (Platform.OS === 'web') {
      return;
    }

    DeviceMotion.setUpdateInterval(DEVICE_MOTION_UPDATE_MS);

    const subscription = DeviceMotion.addListener(({ orientation }) => {
      orientationRef.current = getScreenOrientationFromDeviceMotion(orientation);
      const nextPosture = getDevicePosture(orientation);

      if (nextPosture === 'unknown') {
        postureCandidateRef.current = null;
        return;
      }

      if (devicePostureRef.current === nextPosture) {
        postureCandidateRef.current = null;
        return;
      }

      if (postureCandidateRef.current !== nextPosture) {
        postureCandidateRef.current = nextPosture;
        postureCandidateSinceRef.current = Date.now();
        return;
      }

      const stabilityThreshold =
        nextPosture === 'portrait' ? PORTRAIT_STABILITY_MS : LANDSCAPE_STABILITY_MS;

      if (Date.now() - postureCandidateSinceRef.current < stabilityThreshold) {
        return;
      }

      postureCandidateRef.current = null;
      devicePostureRef.current = nextPosture;
      setDevicePosture(nextPosture);
    });

    return () => {
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web') {
      return;
    }

    Accelerometer.setUpdateInterval(ACCELEROMETER_UPDATE_MS);

    const subscription = Accelerometer.addListener((sample) => {
      if (
        devicePostureRef.current !== 'landscape' ||
        !isRoundActive ||
        isResumeCountingDown ||
        isFinishedRef.current ||
        !hasItemsRef.current
      ) {
        return;
      }

      const platform = Platform.OS === 'android' ? 'android' : 'ios';

      // The head returns to rest during the feedback flash: arm then, but never fire.
      if (isFeedbackActiveRef.current) {
        tiltStateRef.current = armTilt(sample, tiltStateRef.current, platform);
        return;
      }

      const result = readTilt(sample, tiltStateRef.current, Date.now(), platform);
      tiltStateRef.current = result.state;

      if (result.action === 'correct') {
        handleCorrectRef.current();
      } else if (result.action === 'pass') {
        handlePassRef.current();
      }
    });

    return () => {
      subscription.remove();
    };
  }, [isResumeCountingDown, isRoundActive]);

  handlePassRef.current = handlePass;
  startRoundRef.current = startRound;
  handleCorrectRef.current = handleCorrect;

  function goToNextItem() {
    if (!hasItems) {
      return;
    }

    if (isPracticeRound && currentIndex + 1 >= items.length) {
      finishPractice();
      return;
    }

    setCurrentIndex((current) => {
      const nextIndex = current + 1;

      if (nextIndex >= items.length) {
        setRoundSeed((currentSeed) => currentSeed + 1);
        return 0;
      }

      return nextIndex;
    });
  }

  function animatePointPop() {
    pointOpacity.setValue(0);
    pointTranslateY.setValue(10);

    Animated.parallel([
      Animated.sequence([
        Animated.timing(pointOpacity, {
          toValue: 1,
          duration: 90,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(pointOpacity, {
          toValue: 0,
          duration: 380,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
      Animated.timing(pointTranslateY, {
        toValue: -22,
        duration: 470,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }

  function animateFeedback(tone: Exclude<FeedbackTone, null>, callback?: () => void) {
    setFeedbackTone(tone);
    if (tone === 'correct') {
      gameFeedback.correct();
    } else {
      gameFeedback.pass();
    }

    flashOpacity.setValue(0);
    contentScale.setValue(0.94);
    contentTranslateY.setValue(8);

    Animated.parallel([
      Animated.sequence([
        Animated.timing(flashOpacity, {
          toValue: 1,
          duration: 70,
          easing: Easing.out(Easing.quad),
          useNativeDriver: false,
        }),
        Animated.timing(flashOpacity, {
          toValue: 0,
          duration: 130,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: false,
        }),
      ]),
      Animated.sequence([
        Animated.parallel([
          Animated.timing(contentScale, {
            toValue: 1.02,
            duration: 140,
            easing: Easing.out(Easing.back(1.4)),
            useNativeDriver: true,
          }),
          Animated.timing(contentTranslateY, {
            toValue: -6,
            duration: 140,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
        ]),
        Animated.parallel([
          Animated.timing(contentScale, {
            toValue: 1,
            duration: 180,
            easing: Easing.inOut(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(contentTranslateY, {
            toValue: 0,
            duration: 180,
            easing: Easing.inOut(Easing.cubic),
            useNativeDriver: true,
          }),
        ]),
      ]),
    ]).start(() => {
      callback?.();
      setFeedbackTone(null);
    });
  }

  function handlePass() {
    if (
      !isRoundActive ||
      isFinished ||
      isOrientationBlocked ||
      isAppPaused ||
      isResumeCountingDown ||
      isFeedbackActive
    ) {
      return;
    }

    const itemName = currentItem ? t(currentItem.nameKey) : t('app.game.empty');

    // Practice cards don't count: no card history and no word analytics.
    if (!isPracticeRound) {
      if (currentItem) {
        markCardSeen(currentItem);
      }

      getPostHogClient().capture('word_passed', {
        word: itemName,
        item_id: currentItem?.id ?? null,
        category_id: currentItem?.categoryId ?? null,
        category_ids: selectedCategoryIds,
        round_index_in_session: activeRoundRef.current?.index ?? null,
      });
    }
    animateFeedback('pass', () => {
      setPasses((current) => current + 1);
      setMissedItems((current) => [...current, itemName]);
      goToNextItem();
    });
  }

  function handleCorrect() {
    if (
      !isRoundActive ||
      isFinished ||
      isOrientationBlocked ||
      isAppPaused ||
      isResumeCountingDown ||
      isFeedbackActive
    ) {
      return;
    }

    const itemName = currentItem ? t(currentItem.nameKey) : t('app.game.empty');

    if (!isPracticeRound) {
      if (currentItem) {
        markCardSeen(currentItem);
      }

      getPostHogClient().capture('word_guessed_correct', {
        word: itemName,
        item_id: currentItem?.id ?? null,
        category_id: currentItem?.categoryId ?? null,
        category_ids: selectedCategoryIds,
        round_index_in_session: activeRoundRef.current?.index ?? null,
      });
    }
    animateFeedback('correct', () => {
      animatePointPop();
      setScore((current) => current + 1);
      setCorrectItems((current) => [...current, itemName]);
      goToNextItem();
    });
  }

  // Fades in now; the linger effect fades it out GESTURE_HINT_LINGER_MS into live play.
  function showTutorial() {
    setIsTutorialVisible(true);
    tutorialOpacity.stopAnimation();
    tutorialOpacity.setValue(0);

    Animated.timing(tutorialOpacity, {
      toValue: 1,
      duration: 180,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }

  function clearPostRoundPaywallTimer() {
    if (!postRoundPaywallTimerRef.current) {
      return;
    }

    clearTimeout(postRoundPaywallTimerRef.current);
    postRoundPaywallTimerRef.current = null;
  }

  function clearTrackingOfferTimer() {
    if (!trackingOfferTimerRef.current) {
      return;
    }

    clearTimeout(trackingOfferTimerRef.current);
    trackingOfferTimerRef.current = null;
  }

  function resetRound(nextTimeMode = selectedTimeMode) {
    flashOpacity.stopAnimation();
    contentScale.stopAnimation();
    contentTranslateY.stopAnimation();

    flashOpacity.setValue(0);
    contentScale.setValue(1);
    contentTranslateY.setValue(0);
    pointOpacity.setValue(0);
    pointTranslateY.setValue(10);
    confettiProgress.forEach((progress) => {
      progress.stopAnimation();
      progress.setValue(0);
    });
    clearPostRoundPaywallTimer();
    clearTrackingOfferTimer();
    setIsTrackingPrePromptVisible(false);
    setIsConfettiVisible(false);
    setFeedbackTone(null);
    setTimeLeft(TIME_MODES[nextTimeMode]);
    setCurrentIndex(0);
    setScore(0);
    setPasses(0);
    setCorrectItems([]);
    setMissedItems([]);
    setResumeCountdown(null);
    wasPausedDuringRoundRef.current = false;
    recordedFinishedRoundSeedRef.current = null;
    celebratedFinishedRoundSeedRef.current = null;
    didInterruptThisBreakRef.current = false;
    setRoundSeed((current) => current + 1);
  }

  function beginRoundWithCountdown() {
    setIsRoundActive(true);
    setResumeCountdown(RESUME_COUNTDOWN_SECONDS);
    gameFeedback.countdown();
  }

  function showQuickHintIfLearning() {
    // Veterans who learned the old sideways gesture get a refresher for the new one.
    const needsRefresher = roundsPlayed > 0 && needsGestureRefresher();

    if (roundsPlayed < QUICK_HINT_MAX_ROUNDS || needsRefresher) {
      showTutorial();
      markGestureLearned();
    }
  }

  function startRound(timeMode: TimeMode) {
    setSelectedTimeMode(timeMode);

    // Only brand-new players: someone who already finished a round knows the gesture.
    if (roundsPlayed === 0 && !isTutorialDone() && practiceItems.length > 0) {
      setIsFirstRunIntroVisible(true);
      getPostHogClient().capture('tutorial_started', { time_mode: timeMode });
      return;
    }

    resetRound(timeMode);
    beginRoundWithCountdown();
    pendingRoundStartRef.current = true;
    showQuickHintIfLearning();
  }

  function startPracticeRound() {
    setIsFirstRunIntroVisible(false);
    setIsPracticeRound(true);
    resetRound();
    beginRoundWithCountdown();
    showTutorial();
    getPostHogClient().capture('tutorial_practice_started', {
      card_count: practiceItems.length,
    });
  }

  function startRealRoundAfterTutorial() {
    markTutorialDone();
    setIsFirstRunIntroVisible(false);
    setIsPracticeRound(false);
    resetRound();
    beginRoundWithCountdown();
    pendingRoundStartRef.current = true;
    showTutorial();
  }

  function skipTutorial() {
    getPostHogClient().capture('tutorial_skipped', {
      step: isPracticeRound ? 'practice' : 'intro',
    });
    startRealRoundAfterTutorial();
  }

  function finishPractice() {
    getPostHogClient().capture('tutorial_completed', {
      card_count: practiceItems.length,
    });
    startRealRoundAfterTutorial();
  }

  function performRestart() {
    resetRound();
    beginRoundWithCountdown();
    roundSourceRef.current = 'restart';
    pendingRoundStartRef.current = true;
    showQuickHintIfLearning();
  }

  function performNewMatch() {
    router.dismissAll();
    router.replace({
      pathname: '/categories',
      params: {
        from: 'round_end',
      },
    });
  }

  function closePostRoundPaywall() {
    setIsPostRoundPaywallOpen(false);
  }

  async function maybeShowInterstitialBeforeNextAction(action: RoundEndAction) {
    // Never stack an interstitial on top of the post-round paywall in the same break.
    if (didInterruptThisBreakRef.current || !shouldShowInterstitialAd()) {
      return;
    }

    didInterruptThisBreakRef.current = true;
    setIsBetweenRoundsAdLoading(true);

    try {
      trackMonetizationEvent('interstitial_ad_requested', {
        action,
        rounds_played: roundsPlayed,
      });
      const didShowAd = await showInterstitialAdBetweenRounds();

      trackMonetizationEvent(didShowAd ? 'interstitial_ad_shown' : 'interstitial_ad_skipped', {
        action,
        rounds_played: roundsPlayed,
      });

      if (didShowAd) {
        markInterstitialShown();
      }
    } finally {
      setIsBetweenRoundsAdLoading(false);
    }
  }

  async function handleRestart() {
    if (isBetweenRoundsAdLoading) {
      return;
    }

    await maybeShowInterstitialBeforeNextAction('restart');
    performRestart();
  }

  async function handleNewMatch() {
    if (isBetweenRoundsAdLoading) {
      return;
    }

    await maybeShowInterstitialBeforeNextAction('new_match');
    performNewMatch();
  }

  function handleContinueAfterOffer() {
    closePostRoundPaywall();
  }

  async function handleUnlock24hPass() {
    const result = await purchaseConsumable('post_round');

    if (result.success) {
      unlock24hPass();
      closePostRoundPaywall();
    }
  }

  async function handleUnlockLifetime() {
    const result = await purchaseLifetime('post_round');

    if (result.success) {
      closePostRoundPaywall();
    }
  }

  async function handleRevenueCatPaywall() {
    await presentPaywallIfNeeded('post_round');
  }

  return (
    <View
      style={[
        styles.container,
        {
          paddingTop: insets.top + (isLandscape ? 12 : 20),
          paddingBottom: insets.bottom + (isLandscape ? 12 : 20),
        },
      ]}>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.feedbackOverlay,
          {
            backgroundColor: feedbackColor,
            opacity: flashOpacity,
          },
        ]}
      />

      {isConfettiVisible ? (
        <View pointerEvents="none" style={styles.confettiOverlay}>
          {confettiParticles.map((particle, index) => {
            const progress = confettiProgress[index];
            const opacity = progress.interpolate({
              inputRange: [0, 0.12, 0.78, 1],
              outputRange: [0, 1, 1, 0],
            });
            const translateX = progress.interpolate({
              inputRange: [0, 1],
              outputRange: [0, particle.driftX],
            });
            const translateY = progress.interpolate({
              inputRange: [0, 1],
              outputRange: [0, particle.fallDistance],
            });
            const rotate = progress.interpolate({
              inputRange: [0, 1],
              outputRange: [`${particle.rotation * -0.35}deg`, `${particle.rotation}deg`],
            });

            return (
              <Animated.View
                key={`confetti-${index}`}
                style={[
                  styles.confettiPiece,
                  {
                    backgroundColor: particle.color,
                    borderRadius: index % 4 === 0 ? 999 : 2,
                    height: index % 3 === 0 ? particle.size * 1.8 : particle.size,
                    left: particle.left,
                    opacity,
                    top: particle.top,
                    transform: [{ translateX }, { translateY }, { rotate }],
                    width: particle.size,
                  },
                ]}
              />
            );
          })}
        </View>
      ) : null}

      {!isFinished ? (
        <View
          style={[
            styles.hud,
            isCompactPortrait && styles.hudCompact,
            isLandscape && styles.hudLandscape,
            // Clears the × button; mirrored on the right so the timer stays centered.
            { paddingLeft: insets.left + 44, paddingRight: insets.right + 44 },
          ]}>
          <View style={[styles.hudPill, isCompactPortrait && styles.hudPillCompact]}>
            <Text
              style={styles.hudLabel}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.72}>
              {t('app.game.scoreLabel')}
            </Text>
            <Text
              style={styles.hudValue}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.7}>
              {score}
            </Text>
          </View>

          <View
            style={[
              styles.timerContainer,
              isCompactPortrait && styles.timerContainerCompact,
              isFinalCountdown && styles.timerDanger,
              isFeedbackActive && styles.timerFeedback,
            ]}>
            <Text
              style={[
                styles.timer,
                isFinalCountdown && styles.timerDangerText,
                isFeedbackActive && styles.inverseText,
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.78}>
              {isPracticeRound ? t('app.game.practiceLabel') : formatTime(timeLeft)}
            </Text>
            {isFeedbackActive ? (
              <Text
                style={[
                  styles.feedbackText,
                  styles.feedbackTextActive,
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.72}>
                {t(feedbackTone === 'correct' ? 'app.game.feedbackCorrect' : 'app.game.feedbackPass')}
              </Text>
            ) : null}
            <View style={styles.timerBarTrack}>
              <View
                style={[
                  styles.timerBarFill,
                  isFinalCountdown && styles.timerBarFillDanger,
                  { width: `${Math.max(timerProgress, 0) * 100}%` },
                ]}
              />
            </View>
          </View>

          <View style={[styles.hudPill, isCompactPortrait && styles.hudPillCompact]}>
            <Text
              style={styles.hudLabel}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.72}>
              {t('app.game.deckLabel')}
            </Text>
            <Text
              style={styles.hudValue}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.7}>
              {progressText}
            </Text>
          </View>

          {isOrientationBlocked || isAppPaused ? (
            <View style={styles.pausedBadge}>
              <Text style={styles.pausedBadgeText}>{t('app.game.paused')}</Text>
            </View>
          ) : null}
        </View>
      ) : null}

      <Animated.View
        style={[
          styles.content,
          isLandscape && styles.contentLandscape,
          {
            transform: [{ scale: contentScale }, { translateY: contentTranslateY }],
          },
        ]}>
        {!isRoundActive ? (
          <View />
        ) : isFinished ? (
          <View style={[styles.resultContainer, isLandscape && styles.resultContainerLandscape]}>
            <Text style={[styles.resultTitle, isLandscape && styles.resultTitleLandscape]}>
              {t('app.game.timeUp')}
            </Text>
            <View style={styles.resultStats}>
              <View
                style={[
                  styles.resultStatCard,
                  styles.resultStatCorrect,
                  isLandscape && styles.resultStatCardLandscape,
                ]}>
                <Text style={styles.resultLabel}>{t('app.game.scoreLabel')}</Text>
                <Text style={[styles.resultScore, isLandscape && styles.resultScoreLandscape]}>
                  {score}
                </Text>
              </View>
              <View
                style={[
                  styles.resultStatCard,
                  styles.resultStatPass,
                  isLandscape && styles.resultStatCardLandscape,
                ]}>
                <Text style={styles.resultLabel}>{t('app.game.passLabel')}</Text>
                <Text style={[styles.resultPassScore, isLandscape && styles.resultScoreLandscape]}>
                  {passes}
                </Text>
              </View>
            </View>
            <View style={[styles.resultDetails, isLandscape && styles.resultDetailsLandscape]}>
              <View style={styles.resultDetailColumn}>
                <Text style={styles.resultDetailTitle}>{t('app.game.correctDetails')}</Text>
                <ScrollView
                  nestedScrollEnabled
                  showsVerticalScrollIndicator={false}
                  style={[styles.resultDetailList, isLandscape && styles.resultDetailListLandscape]}>
                  {correctItems.length > 0 ? (
                    correctItems.map((itemName, index) => (
                      <Text key={`${itemName}-${index}`} style={styles.resultDetailItem}>
                        {itemName}
                      </Text>
                    ))
                  ) : (
                    <Text style={styles.resultDetailEmpty}>{t('app.game.noCorrect')}</Text>
                  )}
                </ScrollView>
              </View>

              <View style={styles.resultDetailColumn}>
                <Text style={styles.resultDetailTitle}>{t('app.game.passLabel')}</Text>
                <ScrollView
                  nestedScrollEnabled
                  showsVerticalScrollIndicator={false}
                  style={[styles.resultDetailList, isLandscape && styles.resultDetailListLandscape]}>
                  {missedItems.length > 0 ? (
                    missedItems.map((itemName, index) => (
                      <Text key={`${itemName}-${index}`} style={styles.resultDetailItem}>
                        {itemName}
                      </Text>
                    ))
                  ) : (
                    <Text style={styles.resultDetailEmpty}>{t('app.game.noPasses')}</Text>
                  )}
                </ScrollView>
              </View>
            </View>
          </View>
        ) : isResumeCountingDown || isAppPaused ? (
          <View style={styles.hiddenPromptStage} />
        ) : isOrientationBlocked ? (
          <View style={styles.orientationWarning}>
            <Image
              source={rotateDeviceWarningImage}
              style={styles.orientationWarningImage}
              resizeMode="contain"
            />
            <Text style={styles.orientationWarningTitle}>
              {t('app.game.tiltHintPortraitTitle')}
            </Text>
            <Text style={styles.orientationWarningDescription}>
              {t('app.game.tiltHintPortrait')}
            </Text>
            {isPracticeRound ? (
              <Pressable
                onPress={skipTutorial}
                style={({ pressed }) => [styles.practiceSkipButton, pressed && styles.buttonPressed]}>
                <Text style={styles.practiceSkipText}>{t('app.game.firstRun.skipPractice')}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : (
          <View style={[styles.itemContent, isLandscape && styles.itemContentLandscape]}>
            <View style={styles.stageTapTarget}>
              <Animated.View
                style={[
                  styles.stageCard,
                  isLandscape && styles.stageCardLandscape,
                  isFeedbackActive && styles.stageCardFeedback,
                  {
                    opacity: itemOpacity,
                    transform: [{ translateX: itemTranslateX }],
                  },
                ]}>
                <Text style={[styles.stageKicker, isLandscape && styles.stageKickerLandscape]}>
                  {t('app.game.currentPrompt')}
                </Text>
                <Text
                  style={[
                    styles.nameText,
                    isLandscape && styles.nameTextLandscape,
                    isFeedbackActive && styles.inverseText,
                  ]}
                  adjustsFontSizeToFit
                  minimumFontScale={0.62}
                  numberOfLines={isLandscape ? 2 : 3}>
                  {currentItem ? t(currentItem.nameKey) : t('app.game.empty')}
                </Text>
                {currentItem ? (
                  <Text
                    style={[
                      styles.descriptionText,
                      isLandscape && styles.descriptionTextLandscape,
                      isFeedbackActive && styles.inverseSubtext,
                    ]}
                    numberOfLines={isLandscape ? 2 : 3}>
                    {t(currentItem.descriptionKey)}
                  </Text>
                ) : null}
                <Animated.Text
                  pointerEvents="none"
                  style={[
                    styles.pointPop,
                    {
                      opacity: pointOpacity,
                      transform: [{ translateY: pointTranslateY }],
                    },
                  ]}>
                  +1
                </Animated.Text>
              </Animated.View>
            </View>
          </View>
        )}
      </Animated.View>

      {isTutorialVisible ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.tutorialOverlay,
            { bottom: insets.bottom + 12, opacity: tutorialOpacity },
          ]}>
          <View style={styles.tutorialPanel}>
            <Text style={styles.tutorialText}>{t('app.game.tutorialDown')}</Text>
            <Text style={styles.tutorialText}>{t('app.game.tutorialUp')}</Text>
          </View>
        </Animated.View>
      ) : null}

      {isFirstRunIntroVisible ? (
        <FirstRunTutorial
          practiceCardCount={practiceItems.length}
          onPractice={startPracticeRound}
          onSkip={skipTutorial}
        />
      ) : null}

      {resumeCountdown !== null ? (
        <View pointerEvents="none" style={styles.resumeCountdownOverlay}>
          <View style={styles.resumeCountdownPanel}>
            <Text style={styles.resumeCountdownNumber}>{resumeCountdown}</Text>
            <Text style={styles.resumeCountdownLabel}>{t('app.game.resumeCountdown')}</Text>
          </View>
        </View>
      ) : null}

      {!isRoundLive && !isFeedbackActive ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('app.game.close')}
          hitSlop={8}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          style={({ pressed }) => [
            styles.closeButton,
            { top: insets.top + 8, left: insets.left + 12 },
            pressed && styles.buttonPressed,
          ]}>
          <Text style={styles.closeButtonText}>×</Text>
        </Pressable>
      ) : null}

      <View style={[styles.bottomArea, isLandscape && styles.bottomAreaLandscape]}>
        {!isRoundActive ? null : isFinished ? (
          <View style={styles.finishedActions}>
            <Pressable
              disabled={isBetweenRoundsAdLoading}
              onPress={handleRestart}
              style={({ pressed }) => [
                styles.primaryButton,
                styles.finishedButtonPrimary,
                isBetweenRoundsAdLoading && styles.disabledButton,
                pressed && styles.buttonPressed,
              ]}>
              <Text style={styles.primaryButtonText}>{t('app.game.nextPlayer')}</Text>
            </Pressable>

            <Pressable
              disabled={isBetweenRoundsAdLoading}
              onPress={handleNewMatch}
              style={({ pressed }) => [
                styles.secondaryButton,
                styles.finishedButton,
                isBetweenRoundsAdLoading && styles.disabledButton,
                pressed && styles.buttonPressed,
              ]}>
              <Text style={styles.secondaryButtonText}>{t('app.game.changeDeck')}</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.gameActions}>
            <Text style={[styles.tiltHint, isFeedbackActive && styles.inverseSubtext]}>
              {t(isLandscape ? 'app.game.tiltHint' : 'app.game.tiltHintPortrait')}
            </Text>
            <View style={[styles.actions, isLandscape && styles.actionsLandscape]}>
              <Pressable
                disabled={
                  isOrientationBlocked || isAppPaused || isResumeCountingDown || isFeedbackActive
                }
                onPress={handleCorrect}
                style={({ pressed }) => [
                  styles.correctButton,
                  isLandscape && styles.actionButtonLandscape,
                  (isOrientationBlocked || isAppPaused || isResumeCountingDown) &&
                    styles.disabledButton,
                  isFeedbackActive && styles.inverseButton,
                  pressed && styles.buttonPressed,
                ]}>
                <Text
                  style={[
                    styles.primaryButtonText,
                    isFeedbackActive && styles.inverseButtonText,
                  ]}>
                  {t('app.game.correct')}
                </Text>
              </Pressable>

              <Pressable
                disabled={
                  isOrientationBlocked || isAppPaused || isResumeCountingDown || isFeedbackActive
                }
                onPress={handlePass}
                style={({ pressed }) => [
                  styles.secondaryButton,
                  isLandscape && styles.actionButtonLandscape,
                  (isOrientationBlocked || isAppPaused || isResumeCountingDown) &&
                    styles.disabledButton,
                  isFeedbackActive && styles.inverseButton,
                  pressed && styles.buttonPressed,
                ]}>
                <Text
                  style={[
                    styles.secondaryButtonText,
                    isFeedbackActive && styles.inverseButtonText,
                  ]}>
                  {t('app.game.pass')}
                </Text>
              </Pressable>
            </View>
          </View>
        )}
      </View>
      <TrackingPrePrompt
        visible={isTrackingPrePromptVisible}
        onDone={() => setIsTrackingPrePromptVisible(false)}
      />
      <PremiumOfferModal
        trigger="post_round"
        visible={isPostRoundPaywallOpen}
        adCooldownRemainingMs={adCooldownRemainingMs}
        canWatchAd={canWatchRewardedAd()}
        isPurchaseLoading={isPurchaseLoading}
        lifetimePrice={lifetimePriceString ?? undefined}
        pass24hPrice={pass24hPriceString ?? undefined}
        purchaseError={revenueCatError}
        onClose={closePostRoundPaywall}
        onOpenCustomerCenter={openCustomerCenter}
        onOpenRevenueCatPaywall={handleRevenueCatPaywall}
        onRestorePurchases={restorePurchases}
        onWatchAdToUnlockSession={handleContinueAfterOffer}
        onUnlock24hPass={handleUnlock24hPass}
        onUnlockLifetime={handleUnlockLifetime}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#111827',
    paddingHorizontal: 20,
  },
  hud: {
    zIndex: 1,
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  hudCompact: {
    gap: 6,
  },
  hudLandscape: {
    maxWidth: 860,
    alignSelf: 'center',
  },
  hudPill: {
    flex: 1,
    flexShrink: 1,
    maxWidth: 112,
    minWidth: 86,
    minHeight: 62,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  hudPillCompact: {
    maxWidth: 82,
    minWidth: 0,
    minHeight: 56,
    borderRadius: 16,
    paddingHorizontal: 6,
    paddingVertical: 6,
  },
  hudLabel: {
    color: 'rgba(255, 255, 255, 0.62)',
    fontSize: 10,
    fontWeight: '900',
    textTransform: 'uppercase',
    textAlign: 'center',
    width: '100%',
  },
  hudValue: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '900',
    textAlign: 'center',
    width: '100%',
  },
  timerContainer: {
    flex: 1.26,
    flexShrink: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 116,
    maxWidth: 150,
    minHeight: 70,
    borderRadius: 22,
    backgroundColor: 'rgba(255, 248, 234, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.16,
    shadowRadius: 18,
    elevation: 9,
  },
  timerContainerCompact: {
    minWidth: 0,
    maxWidth: 116,
    minHeight: 58,
    borderRadius: 18,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  timerFeedback: {
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.32)',
  },
  timerDanger: {
    backgroundColor: 'rgba(239, 68, 68, 0.18)',
    borderWidth: 2,
    borderColor: '#EF4444',
  },
  timer: {
    fontSize: 31,
    fontWeight: '900',
    color: '#FFFFFF',
    textAlign: 'center',
    width: '100%',
  },
  timerDangerText: {
    color: '#FEE2E2',
  },
  timerBarTrack: {
    width: '100%',
    height: 5,
    overflow: 'hidden',
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    marginTop: 4,
  },
  timerBarFill: {
    height: '100%',
    borderRadius: 999,
    backgroundColor: '#22C55E',
  },
  timerBarFillDanger: {
    backgroundColor: '#EF4444',
  },
  feedbackText: {
    marginTop: -2,
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '900',
    textTransform: 'uppercase',
    textAlign: 'center',
    width: '100%',
  },
  feedbackTextActive: {
    color: '#FFFFFF',
  },
  pausedBadge: {
    position: 'absolute',
    bottom: -28,
    alignSelf: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#F97316',
  },
  pausedBadgeText: {
    fontSize: 12,
    fontWeight: '800',
    textTransform: 'uppercase',
    color: '#FFFFFF',
  },
  inverseText: {
    color: '#FFFFFF',
  },
  content: {
    zIndex: 1,
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 18,
  },
  contentLandscape: {
    justifyContent: 'center',
    paddingVertical: 6,
  },
  itemContent: {
    width: '100%',
    alignItems: 'center',
  },
  itemContentLandscape: {
    maxWidth: 900,
  },
  stageTapTarget: {
    width: '100%',
  },
  hiddenPromptStage: {
    width: '100%',
    maxWidth: 900,
    minHeight: 154,
    borderRadius: 26,
    backgroundColor: 'rgba(11, 18, 32, 0.68)',
    borderWidth: 2,
    borderColor: 'rgba(250, 204, 21, 0.28)',
  },
  stageCard: {
    width: '100%',
    minHeight: 310,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    borderRadius: 30,
    backgroundColor: '#1F2937',
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    paddingHorizontal: 18,
    paddingVertical: 26,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 20 },
    shadowOpacity: 0.25,
    shadowRadius: 28,
    elevation: 20,
  },
  stageCardLandscape: {
    minHeight: 172,
    borderRadius: 26,
    backgroundColor: '#0B1220',
    borderColor: '#F97316',
    gap: 6,
    paddingHorizontal: 20,
    paddingVertical: 12,
    shadowColor: '#F97316',
    shadowOpacity: 0.18,
  },
  stageCardFeedback: {
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderColor: 'rgba(255, 255, 255, 0.34)',
  },
  stageKicker: {
    overflow: 'hidden',
    borderRadius: 999,
    backgroundColor: '#F97316',
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
    paddingHorizontal: 12,
    paddingVertical: 7,
    textTransform: 'uppercase',
  },
  stageKickerLandscape: {
    fontSize: 10,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  pointPop: {
    position: 'absolute',
    top: 26,
    right: 28,
    color: '#22C55E',
    fontSize: 34,
    fontWeight: '900',
  },
  nameText: {
    width: '100%',
    fontSize: 66,
    lineHeight: 70,
    fontWeight: '900',
    textAlign: 'center',
    color: '#FFFFFF',
  },
  nameTextLandscape: {
    fontSize: 56,
    lineHeight: 60,
  },
  descriptionText: {
    maxWidth: 360,
    fontSize: 18,
    lineHeight: 25,
    fontWeight: '700',
    textAlign: 'center',
    color: 'rgba(255, 255, 255, 0.74)',
  },
  descriptionTextLandscape: {
    maxWidth: 680,
    fontSize: 15,
    lineHeight: 20,
  },
  inverseSubtext: {
    color: 'rgba(255, 255, 255, 0.92)',
  },
  resultContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    width: '100%',
    minHeight: 320,
    borderRadius: 30,
    backgroundColor: '#1F2937',
    borderWidth: 2,
    borderColor: '#F97316',
    padding: 18,
  },
  resultContainerLandscape: {
    minHeight: 188,
    maxWidth: 760,
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  orientationWarning: {
    width: '100%',
    maxWidth: 520,
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 24,
    paddingVertical: 28,
    borderRadius: 28,
    backgroundColor: '#1F2937',
    borderWidth: 2,
    borderColor: '#F97316',
  },
  orientationWarningImage: {
    width: '100%',
    maxWidth: 320,
    height: 220,
  },
  orientationWarningTitle: {
    fontSize: 24,
    fontWeight: '900',
    textAlign: 'center',
    color: '#FFFFFF',
  },
  orientationWarningDescription: {
    fontSize: 17,
    lineHeight: 26,
    fontWeight: '700',
    textAlign: 'center',
    color: 'rgba(255, 255, 255, 0.72)',
  },
  resultTitle: {
    fontSize: 34,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  resultTitleLandscape: {
    fontSize: 24,
  },
  resultStats: {
    width: '100%',
    flexDirection: 'row',
    gap: 12,
  },
  resultStatCard: {
    flex: 1,
    minHeight: 104,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    paddingVertical: 10,
  },
  resultStatCardLandscape: {
    minHeight: 68,
    borderRadius: 16,
    paddingVertical: 6,
  },
  resultStatCorrect: {
    borderColor: 'rgba(34, 197, 94, 0.58)',
  },
  resultStatPass: {
    borderColor: 'rgba(249, 115, 22, 0.58)',
  },
  resultLabel: {
    fontSize: 14,
    fontWeight: '800',
    textAlign: 'center',
    color: 'rgba(255, 255, 255, 0.72)',
  },
  resultScore: {
    fontSize: 54,
    fontWeight: '900',
    color: '#22C55E',
  },
  resultPassScore: {
    fontSize: 54,
    fontWeight: '900',
    color: '#F97316',
  },
  resultScoreLandscape: {
    fontSize: 34,
  },
  resultDetails: {
    width: '100%',
    flexDirection: 'row',
    gap: 12,
  },
  resultDetailsLandscape: {
    gap: 8,
  },
  resultDetailColumn: {
    flex: 1,
    gap: 6,
  },
  resultDetailTitle: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
    textAlign: 'center',
    textTransform: 'uppercase',
  },
  resultDetailList: {
    maxHeight: 116,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  resultDetailListLandscape: {
    maxHeight: 56,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  resultDetailItem: {
    color: 'rgba(255, 255, 255, 0.86)',
    fontSize: 13,
    fontWeight: '800',
    lineHeight: 18,
    textAlign: 'center',
  },
  resultDetailEmpty: {
    color: 'rgba(255, 255, 255, 0.48)',
    fontSize: 12,
    fontWeight: '800',
    lineHeight: 18,
    textAlign: 'center',
  },
  actions: {
    flexDirection: 'row',
    gap: 12,
  },
  gameActions: {
    gap: 12,
  },
  actionsLandscape: {
    width: '100%',
  },
  actionButtonLandscape: {
    minHeight: 50,
  },
  bottomArea: {
    zIndex: 1,
    width: '100%',
    alignSelf: 'center',
    paddingTop: 12,
  },
  bottomAreaLandscape: {
    maxWidth: 680,
    paddingTop: 6,
  },
  finishedActions: {
    width: '100%',
    flexDirection: 'row',
    gap: 12,
  },
  finishedButton: {
    flex: 1,
  },
  finishedButtonPrimary: {
    flex: 1.4,
  },
  primaryButton: {
    flex: 1,
    minHeight: 58,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18,
    backgroundColor: '#FACC15',
  },
  correctButton: {
    flex: 1,
    minHeight: 64,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
    backgroundColor: '#22C55E',
    shadowColor: '#22C55E',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.24,
    shadowRadius: 16,
    elevation: 10,
  },
  secondaryButton: {
    flex: 1,
    minHeight: 64,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.24)',
  },
  buttonPressed: {
    opacity: 0.9,
    transform: [{ translateY: 2 }, { scale: 0.99 }],
  },
  disabledButton: {
    opacity: 0.5,
  },
  inverseButton: {
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.32)',
  },
  primaryButtonText: {
    fontSize: 18,
    fontWeight: '900',
    color: '#111827',
  },
  secondaryButtonText: {
    fontSize: 18,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  tiltHint: {
    textAlign: 'center',
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '800',
    color: 'rgba(255, 255, 255, 0.62)',
  },
  inverseButtonText: {
    color: '#FFFFFF',
  },
  practiceSkipButton: {
    marginTop: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.32)',
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  practiceSkipText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  // Above the 3-2-1 overlay (zIndex 4) and anchored to the bottom edge, so it never
  // overlaps the centered countdown panel (~140pt tall) even on 320pt-tall landscape.
  tutorialOverlay: {
    position: 'absolute',
    right: 12,
    left: 12,
    zIndex: 5,
    alignItems: 'center',
  },
  tutorialPanel: {
    width: '100%',
    maxWidth: 680,
    alignItems: 'center',
    gap: 4,
    borderRadius: 18,
    backgroundColor: 'rgba(17, 24, 39, 0.9)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  tutorialText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
    lineHeight: 16,
    textAlign: 'center',
  },
  closeButton: {
    position: 'absolute',
    zIndex: 20,
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
    backgroundColor: 'rgba(17, 24, 39, 0.55)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
  },
  closeButtonText: {
    color: 'rgba(255, 255, 255, 0.92)',
    fontSize: 28,
    lineHeight: 32,
    fontWeight: '700',
  },
  resumeCountdownOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 4,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(17, 24, 39, 0.48)',
  },
  resumeCountdownPanel: {
    minWidth: 150,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 28,
    backgroundColor: 'rgba(11, 18, 32, 0.94)',
    borderWidth: 2,
    borderColor: '#FACC15',
    paddingHorizontal: 26,
    paddingVertical: 18,
  },
  resumeCountdownNumber: {
    color: '#FACC15',
    fontSize: 74,
    fontWeight: '900',
    lineHeight: 80,
  },
  resumeCountdownLabel: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '900',
    textAlign: 'center',
    textTransform: 'uppercase',
  },
  feedbackOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 0,
  },
  confettiOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 4,
    overflow: 'hidden',
  },
  confettiPiece: {
    position: 'absolute',
  },
});
