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
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FirstRunTutorial } from '@/components/FirstRunTutorial';
import { PracticeDoneOverlay } from '@/components/PracticeDoneOverlay';
import { RotatePhoneHint } from '@/components/RotatePhoneHint';
import { GameButton } from '@/components/ui/GameButton';
import { GameText } from '@/components/ui/GameText';
import { PremiumOfferModal } from '@/components/PremiumOfferModal';
import { toTrackingStatus, TrackingPrePrompt } from '@/components/TrackingPrePrompt';
import { showInterstitialAdBetweenRounds } from '@/lib/admob';
import { buildDeck, markCardSeen } from '@/lib/card-history';
import { FEEDBACK_CONTENT_MS, FEEDBACK_FLASH_MS } from '@/lib/feedback-timing';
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
import { getGameStage, type GameStage } from '@/lib/game-stage';
import { getPracticeItems } from '@/lib/practice';
import { addRoundCard, type RoundCard } from '@/lib/round-cards';
import { theme } from '@/lib/theme';
import { useRevenueCat } from '@/lib/revenuecat';
import {
  ROUND_MODE_SECONDS,
  roundModeFromParam,
  type RoundMode,
  type StartSource,
} from '@/lib/round-mode';
import { shouldOfferTrackingPrompt } from '@/lib/tracking-permission';
import {
  INITIAL_POSTURE_STABILITY,
  readPostureFromGravity,
  screenLockForSide,
  stepPosture,
} from '@/lib/device-posture';
import { armTilt, INITIAL_TILT_STATE, readTilt, type TiltState } from '@/lib/tilt';

// ATT is offered at most once per app process, even if the game screen remounts.
let trackingOfferedThisSession = false;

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
// How long "Pronto! Agora vale" stays before the real round's 3-2-1.
const PRACTICE_DONE_MS = 1200;
const CONFETTI_PARTICLE_COUNT = 56;
const CONFETTI_COLORS = [
  theme.colors.accent,
  theme.colors.correct,
  theme.colors.pass,
  theme.colors.text,
  theme.colors.textMuted,
  theme.colors.surfaceRaised,
];

type FeedbackTone = 'pass' | 'correct' | null;

type DevicePosture = 'portrait' | 'landscape' | 'unknown';
type RoundEndAction = 'restart' | 'new_match';
// How the player got into the round, for round_started / game_completed.
type RoundSource = StartSource | 'restart';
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
  return value === 'deck_of_day' || value === 'mix' ? value : 'deck_preview';
}

// Easy, universally known cards for the first-run practice round.
const practiceItems = getPracticeItems();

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
    purchaseConsumable,
    purchaseLifetime,
    restorePurchases,
  } = useRevenueCat();
  const [devicePosture, setDevicePosture] = useState<DevicePosture>('unknown');
  const [isPostRoundPaywallOpen, setIsPostRoundPaywallOpen] = useState(false);
  const [isConfettiVisible, setIsConfettiVisible] = useState(false);
  const [isBetweenRoundsAdLoading, setIsBetweenRoundsAdLoading] = useState(false);
  // Starts with the requested length: the idle-reset effect below runs in the same commit
  // as the autostart and would otherwise put the default 90 s back.
  const [selectedTimeMode, setSelectedTimeMode] = useState<RoundMode>(() =>
    roundModeFromParam(params.autostart)
  );
  const [isRoundActive, setIsRoundActive] = useState(false);
  const [isTutorialVisible, setIsTutorialVisible] = useState(false);
  const [isFirstRunIntroVisible, setIsFirstRunIntroVisible] = useState(false);
  // Untimed, unscored round with easy cards right after the first-run intro.
  const [isPracticeRound, setIsPracticeRound] = useState(false);
  // "Pronto! Agora vale" between the practice and the real round.
  const [isPracticeDoneVisible, setIsPracticeDoneVisible] = useState(false);
  const isPracticeDoneRef = useRef(false);
  const startRealRoundAfterTutorialRef = useRef<() => void>(() => {});
  const visitStartedAtRef = useRef(Date.now());
  const roundsCompletedInVisitRef = useRef(0);
  const exitContextRef = useRef<{ stage: GameStage; isPractice: boolean }>({
    stage: 'starting',
    isPractice: false,
  });
  // Counted in the handlers, so the last practice card is included.
  const practiceCountsRef = useRef({ correct: 0, pass: 0 });
  const [resumeCountdown, setResumeCountdown] = useState<number | null>(null);
  const [isAppActive, setIsAppActive] = useState(AppState.currentState !== 'background');
  const isLandscape = devicePosture === 'landscape';
  const totalTimeInSeconds = ROUND_MODE_SECONDS[selectedTimeMode];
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
  const [roundCards, setRoundCards] = useState<RoundCard[]>([]);
  const [feedbackTone, setFeedbackTone] = useState<FeedbackTone>(null);

  const flashOpacity = useRef(new Animated.Value(0)).current;
  const contentScale = useRef(new Animated.Value(1)).current;
  const contentTranslateY = useRef(new Animated.Value(0)).current;
  const itemOpacity = useRef(new Animated.Value(1)).current;
  const itemTranslateX = useRef(new Animated.Value(0)).current;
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
  const areControlsDisabled =
    isOrientationBlocked ||
    isAppPaused ||
    isResumeCountingDown ||
    isFeedbackActive ||
    isPracticeDoneVisible;
  // Read when the screen goes away (game_exited): where the player was at that moment.
  exitContextRef.current = {
    stage: getGameStage({
      isFirstRunIntroVisible,
      isFinished,
      isPracticeDoneVisible,
      isOrientationBlocked,
      isResumeCountingDown,
      isRoundActive,
      isPracticeRound,
    }),
    isPractice: isPracticeRound,
  };
  const feedbackColor = feedbackTone === 'correct' ? theme.colors.correct : theme.colors.pass;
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
  const startRoundRef = useRef<(timeMode: RoundMode) => void>(() => {});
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
    startRoundRef.current(roundModeFromParam(params.autostart));
  }, [params.autostart]);

  if (activeRoundRef.current) {
    roundStatsRef.current = {
      time_mode: selectedTimeMode,
      category_ids: selectedCategoryIds,
      category_count: selectedCategoryIds.length,
      score,
      passes,
      cards_answered: score + passes,
      seconds_played: ROUND_MODE_SECONDS[selectedTimeMode] - timeLeft,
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
    // On iOS the screen follows gravity through explicit locks (see the posture effect below),
    // which also works with Portrait Orientation Lock on.
    void ScreenOrientation.lockAsync(
      Platform.OS === 'android'
        ? ScreenOrientation.OrientationLock.ALL
        : ScreenOrientation.OrientationLock.PORTRAIT_UP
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
    isPracticeDoneRef.current = isPracticeDoneVisible;
  }, [isPracticeDoneVisible]);

  // Every way out of the game screen (×, "Trocar deck", back gesture): where they were and how
  // long they stayed, so a screen where people get stuck shows up in the data.
  useEffect(() => {
    const visitStartedAt = visitStartedAtRef.current;

    return () => {
      getPostHogClient().capture('game_exited', {
        stage: exitContextRef.current.stage,
        is_practice: exitContextRef.current.isPractice,
        seconds_on_screen: Math.round((Date.now() - visitStartedAt) / 1000),
        rounds_completed: roundsCompletedInVisitRef.current,
      });
    };
  }, []);

  // The real round starts PRACTICE_DONE_MS after "Pronto! Agora vale" shows. The timer only
  // runs while the app is in front (it re-arms on return) and dies with the screen.
  useEffect(() => {
    if (!isPracticeDoneVisible || !isAppActive) {
      return;
    }

    const timer = setTimeout(() => {
      setIsPracticeDoneVisible(false);
      startRealRoundAfterTutorialRef.current();
    }, PRACTICE_DONE_MS);

    return () => clearTimeout(timer);
  }, [isAppActive, isPracticeDoneVisible]);

  useEffect(() => {
    hasItemsRef.current = hasItems;
  }, [hasItems]);

  useEffect(() => {
    devicePostureRef.current = devicePosture;
  }, [devicePosture]);

  useEffect(() => {
    // "Pronto! Agora vale" leads into the real round's own 3-2-1: a pause in between must
    // not start a resume countdown hidden under it (the player would hear 3, 2, 3, 2, 1).
    if (!isRoundActive || isFinished || isPracticeDoneVisible) {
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
  }, [
    isAppPaused,
    isFinished,
    isOrientationBlocked,
    isPracticeDoneVisible,
    isRoundActive,
    resumeCountdown,
  ]);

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
    roundsCompletedInVisitRef.current += 1;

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

  // Android: DeviceMotion reads the display rotation, which ALL keeps following the sensor.
  useEffect(() => {
    if (Platform.OS !== 'android') {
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

  // iOS: UIDevice orientation (what DeviceMotion reports) stays portrait while Portrait
  // Orientation Lock is on, so the round would never start. Read gravity instead and turn
  // the screen from the app.
  useEffect(() => {
    if (Platform.OS !== 'ios') {
      return;
    }

    Accelerometer.setUpdateInterval(ACCELEROMETER_UPDATE_MS);
    let stability = INITIAL_POSTURE_STABILITY;

    const subscription = Accelerometer.addListener((sample) => {
      const step = stepPosture(stability, readPostureFromGravity(sample), Date.now(), {
        portrait: PORTRAIT_STABILITY_MS,
        landscape: LANDSCAPE_STABILITY_MS,
      });
      stability = step.state;

      if (!step.changed) {
        return;
      }

      const nextPosture = step.changed === 'portrait' ? 'portrait' : 'landscape';
      void ScreenOrientation.lockAsync(
        step.changed === 'portrait'
          ? ScreenOrientation.OrientationLock.PORTRAIT_UP
          : screenLockForSide(step.changed)
      );

      if (devicePostureRef.current !== nextPosture) {
        devicePostureRef.current = nextPosture;
        setDevicePosture(nextPosture);
      }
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
      if (isFeedbackActiveRef.current || isPracticeDoneRef.current) {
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
  startRealRoundAfterTutorialRef.current = startRealRoundAfterTutorial;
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
          duration: FEEDBACK_FLASH_MS.fadeIn,
          easing: Easing.out(Easing.quad),
          useNativeDriver: false,
        }),
        Animated.delay(FEEDBACK_FLASH_MS.hold),
        Animated.timing(flashOpacity, {
          toValue: 0,
          duration: FEEDBACK_FLASH_MS.fadeOut,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: false,
        }),
      ]),
      Animated.sequence([
        Animated.parallel([
          Animated.timing(contentScale, {
            toValue: 1.02,
            duration: FEEDBACK_CONTENT_MS.pop,
            easing: Easing.out(Easing.back(1.4)),
            useNativeDriver: true,
          }),
          Animated.timing(contentTranslateY, {
            toValue: -6,
            duration: FEEDBACK_CONTENT_MS.pop,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
        ]),
        Animated.parallel([
          Animated.timing(contentScale, {
            toValue: 1,
            duration: FEEDBACK_CONTENT_MS.settle,
            easing: Easing.inOut(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(contentTranslateY, {
            toValue: 0,
            duration: FEEDBACK_CONTENT_MS.settle,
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
      isFeedbackActive ||
      isPracticeDoneVisible
    ) {
      return;
    }

    const itemName = currentItem ? t(currentItem.nameKey) : t('app.game.empty');

    if (isPracticeRound) {
      practiceCountsRef.current.pass += 1;
    }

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
      setRoundCards((current) => addRoundCard(current, itemName, 'pass'));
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
      isFeedbackActive ||
      isPracticeDoneVisible
    ) {
      return;
    }

    const itemName = currentItem ? t(currentItem.nameKey) : t('app.game.empty');

    if (isPracticeRound) {
      practiceCountsRef.current.correct += 1;
    }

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
      setScore((current) => current + 1);
      setRoundCards((current) => addRoundCard(current, itemName, 'correct'));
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
    confettiProgress.forEach((progress) => {
      progress.stopAnimation();
      progress.setValue(0);
    });
    clearPostRoundPaywallTimer();
    clearTrackingOfferTimer();
    setIsTrackingPrePromptVisible(false);
    setIsConfettiVisible(false);
    setFeedbackTone(null);
    setTimeLeft(ROUND_MODE_SECONDS[nextTimeMode]);
    setCurrentIndex(0);
    setScore(0);
    setPasses(0);
    setRoundCards([]);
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

  function startRound(timeMode: RoundMode) {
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
    practiceCountsRef.current = { correct: 0, pass: 0 };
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
      correct_count: practiceCountsRef.current.correct,
      pass_count: practiceCountsRef.current.pass,
    });
    // Saved now: if the app dies during "Pronto! Agora vale", "Como jogar" must not return.
    markTutorialDone();
    gameFeedback.end();
    setIsPracticeDoneVisible(true);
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
      pathname: '/',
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

  return (
    <View
      style={[
        styles.container,
        {
          paddingTop: insets.top + (isLandscape ? 12 : 20),
          paddingBottom: insets.bottom + (isLandscape ? 12 : 20),
        },
      ]}>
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

      {!isFinished && !isOrientationBlocked ? (
        <View
          style={[
            styles.hud,
            isLandscape && styles.hudLandscape,
            // Clears the × button; mirrored on the right so the row stays centered.
            { paddingLeft: insets.left + 44, paddingRight: insets.right + 44 },
          ]}>
          <View style={styles.timerBarTrack}>
            <View
              style={[
                styles.timerBarFill,
                isFinalCountdown && styles.timerBarFillDanger,
                { width: `${Math.max(timerProgress, 0) * 100}%` },
              ]}
            />
          </View>
          <View style={styles.hudRow}>
            <GameText variant="label" tone="muted" style={styles.tabular}>
              {isPracticeRound
                ? t('app.game.practiceProgress', {
                    current: Math.min(currentIndex + 1, items.length),
                    total: items.length,
                  })
                : formatTime(timeLeft)}
            </GameText>
            {isAppPaused ? (
              <GameText variant="label" tone="accent">
                {t('app.game.paused')}
              </GameText>
            ) : null}
            <GameText variant="label" tone="muted">
              {t('app.game.scoreCount', { count: score })}
            </GameText>
          </View>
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
          <View style={[styles.result, isLandscape && styles.resultLandscape]}>
            <View style={[styles.resultSummary, isLandscape && styles.resultSummaryLandscape]}>
              <GameText variant="heading" tone="muted">
                {t('app.game.timeUp')}
              </GameText>
              <View style={styles.resultNumbers}>
                <View style={styles.resultNumber}>
                  <GameText variant="display" tone="accent" style={styles.tabular}>
                    {score}
                  </GameText>
                  <GameText variant="label" tone="muted">
                    {t('app.game.correctCount', { count: score })}
                  </GameText>
                </View>
                <View style={styles.resultNumber}>
                  <GameText variant="heading" style={styles.tabular}>
                    {passes}
                  </GameText>
                  <GameText variant="label" tone="muted">
                    {t('app.game.passCount', { count: passes })}
                  </GameText>
                </View>
              </View>
            </View>
            <ScrollView
              nestedScrollEnabled
              showsVerticalScrollIndicator={false}
              style={styles.resultList}
              contentContainerStyle={styles.resultListContent}>
              {roundCards.length > 0 ? (
                roundCards.map((card, index) => (
                  <View key={`${card.name}-${index}`} style={styles.resultRow}>
                    <GameText numberOfLines={1} style={styles.resultRowName}>
                      {card.name}
                    </GameText>
                    {card.result === 'correct' ? (
                      <GameText variant="heading" style={styles.resultCorrectMark}>
                        ✓
                      </GameText>
                    ) : (
                      <GameText variant="label" tone="muted">
                        {t('app.game.passedTag')}
                      </GameText>
                    )}
                  </View>
                ))
              ) : (
                <GameText tone="muted" style={styles.centered}>
                  {t('app.game.noCards')}
                </GameText>
              )}
            </ScrollView>
          </View>
        ) : isResumeCountingDown || isAppPaused ? (
          <View />
        ) : isOrientationBlocked ? (
          <View style={styles.orientationWarning}>
            <RotatePhoneHint />
          </View>
        ) : (
          <Animated.View
            style={[
              styles.stage,
              { opacity: itemOpacity, transform: [{ translateX: itemTranslateX }] },
            ]}>
            <GameText
              variant="word"
              tone="accent"
              style={styles.word}
              adjustsFontSizeToFit
              minimumFontScale={0.5}
              numberOfLines={isLandscape ? 2 : 3}>
              {currentItem ? t(currentItem.nameKey) : t('app.game.empty')}
            </GameText>
            {currentItem ? (
              <GameText tone="muted" numberOfLines={1} style={styles.centered}>
                {t(currentItem.descriptionKey)}
              </GameText>
            ) : null}
          </Animated.View>
        )}
      </Animated.View>

      <Animated.View
        pointerEvents="none"
        style={[styles.feedbackOverlay, { backgroundColor: feedbackColor, opacity: flashOpacity }]}>
        {feedbackTone ? (
          <GameText variant="display" tone="onAccent" style={styles.centered}>
            {t(feedbackTone === 'correct' ? 'app.game.feedbackCorrect' : 'app.game.feedbackPass')}
          </GameText>
        ) : null}
      </Animated.View>

      {isTutorialVisible ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.tutorialOverlay,
            { bottom: insets.bottom + 12, opacity: tutorialOpacity },
          ]}>
          <View style={styles.tutorialPanel}>
            <GameText variant="label" style={styles.centered}>
              {t('app.game.tutorialDown')}
            </GameText>
            <GameText variant="label" style={styles.centered}>
              {t('app.game.tutorialUp')}
            </GameText>
          </View>
        </Animated.View>
      ) : null}

      {isPracticeDoneVisible ? <PracticeDoneOverlay /> : null}

      {isFirstRunIntroVisible ? (
        <FirstRunTutorial
          practiceCardCount={practiceItems.length}
          onPractice={startPracticeRound}
          onSkip={skipTutorial}
        />
      ) : null}

      {resumeCountdown !== null ? (
        <View pointerEvents="none" style={styles.resumeCountdownOverlay}>
          <GameText variant="display" tone="accent">
            {resumeCountdown}
          </GameText>
          <GameText variant="label" tone="muted">
            {t('app.game.resumeCountdown')}
          </GameText>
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
            pressed && styles.closeButtonPressed,
          ]}>
          <GameText variant="heading">×</GameText>
        </Pressable>
      ) : null}

      <View style={[styles.bottomArea, isLandscape && styles.bottomAreaLandscape]}>
        {!isRoundActive ? null : isFinished ? (
          <View style={styles.finishedActions}>
            <GameButton
              label={t('app.game.nextPlayer')}
              onPress={handleRestart}
              disabled={isBetweenRoundsAdLoading}
              style={styles.finishedButtonPrimary}
            />
            <GameButton
              variant="secondary"
              label={t('app.game.changeDeck')}
              onPress={handleNewMatch}
              disabled={isBetweenRoundsAdLoading}
              style={styles.finishedButton}
            />
          </View>
        ) : isOrientationBlocked ? null : (
          <View style={[styles.gameActions, isLandscape && styles.gameActionsLandscape]}>
            <GameButton
              size="md"
              label={t('app.game.correct')}
              onPress={handleCorrect}
              disabled={areControlsDisabled}
              style={styles.actionButton}
            />
            <GameButton
              size="md"
              variant="secondary"
              label={t('app.game.pass')}
              onPress={handlePass}
              disabled={areControlsDisabled}
              style={styles.actionButton}
            />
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
        onRestorePurchases={restorePurchases}
        onWatchAdToUnlockSession={handleContinueAfterOffer}
        onUnlock24hPass={handleUnlock24hPass}
        onUnlockLifetime={handleUnlockLifetime}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  result: {
    width: '100%',
    maxWidth: 520,
    flex: 1,
    gap: theme.space.lg,
  },

  resultLandscape: {
    maxWidth: 860,
    flexDirection: 'row',
    alignItems: 'stretch',
  },

  resultSummary: {
    alignItems: 'center',
    gap: theme.space.sm,
  },

  resultSummaryLandscape: {
    flex: 1,
    justifyContent: 'center',
  },

  resultNumbers: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: theme.space.xl,
  },

  resultNumber: {
    alignItems: 'center',
  },

  resultList: {
    flex: 1,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surface,
  },

  resultListContent: {
    padding: theme.space.lg,
    gap: theme.space.sm,
  },

  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.space.md,
  },

  resultRowName: {
    flex: 1,
  },

  resultCorrectMark: {
    color: theme.colors.correct,
  },

  finishedActions: {
    flexDirection: 'row',
    gap: theme.space.md,
  },

  finishedButtonPrimary: {
    flex: 1.4,
  },

  finishedButton: {
    flex: 1,
  },

  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
    paddingHorizontal: theme.space.xl,
  },

  centered: {
    textAlign: 'center',
  },

  tabular: {
    fontVariant: ['tabular-nums'],
  },

  hud: {
    zIndex: 1,
    width: '100%',
    gap: theme.space.sm,
  },

  hudLandscape: {
    maxWidth: 860,
    alignSelf: 'center',
  },

  hudRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.space.md,
  },

  timerBarTrack: {
    height: 6,
    overflow: 'hidden',
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.surface,
  },

  timerBarFill: {
    height: '100%',
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.accent,
  },

  timerBarFillDanger: {
    backgroundColor: theme.colors.pass,
  },

  stage: {
    width: '100%',
    maxWidth: 900,
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.space.md,
    paddingHorizontal: theme.space.md,
  },

  word: {
    width: '100%',
    textAlign: 'center',
  },

  orientationWarning: {
    width: '100%',
    maxWidth: 520,
    alignItems: 'center',
    gap: theme.space.md,
  },

  gameActions: {
    gap: theme.space.md,
  },

  gameActionsLandscape: {
    flexDirection: 'row',
    width: '100%',
  },

  actionButton: {
    flex: 1,
  },

  tutorialOverlay: {
    position: 'absolute',
    right: theme.space.md,
    left: theme.space.md,
    zIndex: 5,
    alignItems: 'center',
  },

  tutorialPanel: {
    gap: theme.space.xs,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surface,
    paddingHorizontal: theme.space.lg,
    paddingVertical: theme.space.md,
  },

  closeButton: {
    position: 'absolute',
    zIndex: 20,
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.surface,
  },

  closeButtonPressed: {
    backgroundColor: theme.colors.surfaceRaised,
  },

  resumeCountdownOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 4,
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.space.xs,
    backgroundColor: theme.colors.overlay,
  },

  feedbackOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 3,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.space.xl,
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
  // Above the 3-2-1 overlay (zIndex 4) and anchored to the bottom edge, so it never
  // overlaps the centered countdown panel (~140pt tall) even on 320pt-tall landscape.
  confettiOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 4,
    overflow: 'hidden',
  },
  confettiPiece: {
    position: 'absolute',
  },
});
