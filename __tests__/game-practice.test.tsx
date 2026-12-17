import { act, create, type ReactTestRenderer } from 'react-test-renderer';

import { i18n } from '../lib/i18n';

type Sample = { x: number; y: number; z: number };

const mockAccelerometerListeners = new Set<(sample: Sample) => void>();
const mockMarkTutorialDone = jest.fn();
const mockCountdown = jest.fn();
const mockCapture = jest.fn();

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), replace: jest.fn(), dismissAll: jest.fn(), canGoBack: () => true },
  useLocalSearchParams: () => ({ categories: 'animals', autostart: 'normal', source: 'deck_preview' }),
}));

jest.mock('expo-sensors', () => ({
  Accelerometer: {
    setUpdateInterval: jest.fn(),
    addListener: (listener: (sample: Sample) => void) => {
      mockAccelerometerListeners.add(listener);
      return { remove: () => mockAccelerometerListeners.delete(listener) };
    },
  },
  DeviceMotion: {
    setUpdateInterval: jest.fn(),
    addListener: () => ({ remove: () => {} }),
  },
  DeviceMotionOrientation: { Portrait: 0, RightLandscape: 90, UpsideDown: 180, LeftLandscape: -90 },
}));

jest.mock('expo-keep-awake', () => ({ useKeepAwake: () => {} }));

jest.mock('expo-screen-orientation', () => ({
  lockAsync: () => Promise.resolve(),
  getOrientationAsync: () => Promise.resolve(1),
  addOrientationChangeListener: () => ({ remove: () => {} }),
  removeOrientationChangeListener: () => {},
  Orientation: { PORTRAIT_UP: 1, PORTRAIT_DOWN: 2, LANDSCAPE_LEFT: 3, LANDSCAPE_RIGHT: 4 },
  OrientationLock: {
    DEFAULT: 0,
    ALL: 1,
    PORTRAIT_UP: 3,
    LANDSCAPE_LEFT: 6,
    LANDSCAPE_RIGHT: 7,
  },
}));

jest.mock('expo-tracking-transparency', () => ({
  getTrackingPermissionsAsync: () => Promise.resolve({ status: 'granted' }),
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('@/components/PremiumOfferModal', () => ({ PremiumOfferModal: () => null }));
jest.mock('@/components/TrackingPrePrompt', () => ({
  TrackingPrePrompt: () => null,
  toTrackingStatus: () => 'granted',
}));

jest.mock('@/lib/admob', () => ({ showInterstitialAdBetweenRounds: jest.fn() }));
jest.mock('@/lib/posthog', () => ({
  getPostHogClient: () => ({ capture: (...args: unknown[]) => mockCapture(...args) }),
}));
jest.mock('@/lib/card-history', () => ({
  buildDeck: (items: unknown[]) => items,
  markCardSeen: jest.fn(),
}));
jest.mock('@/lib/round-tracking', () => ({
  clearBackgroundRoundSnapshot: jest.fn(),
  nextRoundIndexInSession: () => 1,
  saveBackgroundRoundSnapshot: jest.fn(),
}));
jest.mock('@/lib/onboarding', () => ({
  isTutorialDone: () => false,
  markGestureLearned: jest.fn(),
  markTutorialDone: () => mockMarkTutorialDone(),
  needsGestureRefresher: () => false,
}));
jest.mock('@/lib/game-feedback', () => ({
  gameFeedback: {
    prepare: jest.fn(),
    release: jest.fn(),
    stopAll: jest.fn(),
    correct: jest.fn(),
    pass: jest.fn(),
    tick: jest.fn(),
    countdown: () => mockCountdown(),
    end: jest.fn(),
  },
}));
jest.mock('@/lib/monetization', () => ({
  useMonetization: () => ({
    adCooldownRemainingMs: 0,
    canWatchRewardedAd: () => false,
    markInterstitialShown: jest.fn(),
    markPostRoundPaywallShown: jest.fn(),
    markRoundCompleted: () => 1,
    roundsPlayed: 0,
    shouldShowInterstitialAd: () => false,
    shouldShowPostRoundPaywall: () => false,
    trackMonetizationEvent: jest.fn(),
    unlock24hPass: jest.fn(),
  }),
}));
jest.mock('@/lib/revenuecat', () => ({
  useRevenueCat: () => ({
    errorMessage: null,
    isLoading: false,
    lifetimePriceString: null,
    openCustomerCenter: jest.fn(),
    pass24hPriceString: null,
    purchaseConsumable: jest.fn(),
    purchaseLifetime: jest.fn(),
    restorePurchases: jest.fn(),
  }),
}));

// eslint-disable-next-line import/first
import GameScreen from '../app/game';

const LANDSCAPE: Sample = { x: -1, y: 0, z: 0 };
const PORTRAIT: Sample = { x: 0, y: -1, z: 0 };

let renderer: ReactTestRenderer;
let isMounted = false;

/** Feeds the same gravity sample every 70 ms (the accelerometer rate) for `ms`. */
function hold(sample: Sample, ms: number) {
  for (let elapsed = 0; elapsed < ms; elapsed += 70) {
    act(() => {
      mockAccelerometerListeners.forEach((listener) => listener(sample));
      jest.advanceTimersByTime(70);
    });
  }
}

function texts() {
  return renderer.root
    .findAll((node) => typeof node.props.children === 'string')
    .map((node) => node.props.children as string);
}

function press(label: string) {
  const target = renderer.root.find(
    (node) => node.props.accessibilityLabel === label && typeof node.props.onPress === 'function'
  );
  act(() => target.props.onPress());
}

/** From "Como jogar" through the 3 practice cards, phone on the forehead. */
function playPractice() {
  press('Treinar com 3 cartas');
  hold(LANDSCAPE, 3600); // posture settles, then the 3-2-1

  for (let card = 0; card < 3; card += 1) {
    press('Acertou');
    hold(LANDSCAPE, 420); // feedback flash
  }
}

beforeAll(() => {
  i18n.locale = 'pt';
});

beforeEach(() => {
  jest.useFakeTimers();
  mockAccelerometerListeners.clear();
  mockMarkTutorialDone.mockClear();
  mockCountdown.mockClear();
  mockCapture.mockClear();
  act(() => {
    renderer = create(<GameScreen />);
  });
  isMounted = true;
});

function leaveGame() {
  act(() => renderer.unmount());
  isMounted = false;
}

function exitEvents() {
  return mockCapture.mock.calls.filter(([event]) => event === 'game_exited').map(([, props]) => props);
}

afterEach(() => {
  if (isMounted) {
    leaveGame();
  }
  jest.useRealTimers();
});

describe('saída da partida', () => {
  test('quem sai na tela Como jogar fica registrado nessa etapa', () => {
    hold(LANDSCAPE, 2100);
    leaveGame();

    expect(exitEvents()).toEqual([
      expect.objectContaining({ stage: 'intro', is_practice: false, rounds_completed: 0 }),
    ]);
    expect(exitEvents()[0].seconds_on_screen).toBeGreaterThanOrEqual(2);
  });

  test('quem sai preso na tela de girar fica registrado como rotate', () => {
    press('Treinar com 3 cartas');
    hold(PORTRAIT, 1000);
    leaveGame();

    expect(exitEvents()).toEqual([expect.objectContaining({ stage: 'rotate', is_practice: true })]);
  });
});

describe('fim do treino', () => {
  test('mostra "Pronto! Agora vale" depois da terceira carta', () => {
    playPractice();

    expect(texts()).toContain('Pronto! Agora vale');
  });

  test('o tutorial fica marcado como feito assim que o treino termina', () => {
    playPractice();

    expect(texts()).toContain('Pronto! Agora vale');
    expect(mockMarkTutorialDone).toHaveBeenCalled();
  });

  test('depois do "Pronto!" a rodada de verdade começa com a contagem', () => {
    playPractice();
    mockCountdown.mockClear();

    hold(LANDSCAPE, 1300);

    expect(texts()).not.toContain('Pronto! Agora vale');
    expect(mockCountdown).toHaveBeenCalled();
    expect(texts()).toContain('01:30');
  });

  test('abaixar o celular durante o "Pronto!" não toca uma contagem escondida', () => {
    playPractice();
    mockCountdown.mockClear();

    hold(PORTRAIT, 420);
    hold(LANDSCAPE, 280);

    expect(texts()).toContain('Pronto! Agora vale');
    expect(mockCountdown).not.toHaveBeenCalled();
  });
});
