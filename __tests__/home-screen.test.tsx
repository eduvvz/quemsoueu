import { act, create, type ReactTestRenderer } from 'react-test-renderer';

import { i18n } from '../lib/i18n';

const mockPush = jest.fn();
const mockPreviewProps: { deck: unknown }[] = [];

jest.mock('expo-router', () => ({
  router: { push: (...args: unknown[]) => mockPush(...args) },
  useFocusEffect: () => {},
  useLocalSearchParams: () => ({}),
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('@/components/DeckPreviewSheet', () => ({
  DeckPreviewSheet: (props: { deck: unknown }) => {
    mockPreviewProps.push(props);
    return null;
  },
}));

jest.mock('@/components/PremiumOfferModal', () => ({ PremiumOfferModal: () => null }));

jest.mock('@/lib/admob', () => ({
  gatherAdsConsent: () => Promise.resolve(),
  isAdsPrivacyOptionsRequired: () => Promise.resolve(false),
  showAdsPrivacyOptionsForm: jest.fn(),
  showRewardedAdForPremiumSession: jest.fn(),
}));

jest.mock('@/lib/posthog', () => ({ getPostHogClient: () => ({ capture: jest.fn() }) }));

jest.mock('@/lib/card-history', () => ({
  getSeenCardIds: () => new Set(),
  markCardSeen: jest.fn(),
}));

jest.mock('@/lib/round-mode', () => ({
  ...jest.requireActual('@/lib/round-mode'),
  loadRoundMode: () => 'normal',
  saveRoundMode: jest.fn(),
}));

jest.mock('@/lib/monetization', () => ({
  useMonetization: () => ({
    adCooldownRemainingMs: 0,
    adSessionUnlocks: {},
    canWatchRewardedAd: () => true,
    getCategoryUnlockState: (_id: string, requiresUnlock: boolean) =>
      requiresUnlock ? 'locked' : 'free',
    hasActivePass: false,
    isPremiumUser: false,
    lifetimeUnlocked: false,
    passExpiresAt: null,
    roundsPlayed: 3,
    trackMonetizationEvent: jest.fn(),
    unlock24hPass: jest.fn(),
    watchAdToUnlockSession: jest.fn(),
  }),
}));

jest.mock('@/lib/revenuecat', () => ({
  useRevenueCat: () => ({
    errorMessage: null,
    isLoading: false,
    lifetimePriceString: null,
    openCustomerCenter: jest.fn(),
    pass24hPriceString: null,
    presentPaywallIfNeeded: jest.fn(),
    purchaseConsumable: jest.fn(),
    purchaseLifetime: jest.fn(),
    restorePurchases: jest.fn(),
  }),
}));

// eslint-disable-next-line import/first
import HomeScreen from '../app/index';

beforeAll(() => {
  i18n.locale = 'pt';
});

const mounted: ReactTestRenderer[] = [];

beforeEach(() => {
  mockPush.mockClear();
  mockPreviewProps.length = 0;
});

afterEach(() => {
  mounted.splice(0).forEach((renderer) => act(() => renderer.unmount()));
});

async function render() {
  let renderer!: ReactTestRenderer;
  await act(async () => {
    renderer = create(<HomeScreen />);
  });
  mounted.push(renderer);
  return renderer;
}

function press(renderer: ReactTestRenderer, label: string) {
  const target = renderer.root.find(
    (node) =>
      node.props.accessibilityLabel === label && typeof node.props.onPress === 'function'
  );
  act(() => {
    target.props.onPress();
  });
}

function lastPreviewDeck() {
  return mockPreviewProps[mockPreviewProps.length - 1]?.deck ?? null;
}

describe('Home de decks', () => {
  test('tocar num deck abre a prévia dele', async () => {
    const renderer = await render();

    press(renderer, 'Filmes e TV');

    expect(lastPreviewDeck()).toMatchObject({ kind: 'deck' });
  });

  test('toque logo depois de começar a rodada não abre prévia por cima da partida', async () => {
    const renderer = await render();
    const playLabel = renderer.root.find(
      (node) =>
        typeof node.props.accessibilityLabel === 'string' &&
        node.props.accessibilityLabel.startsWith('Jogar: ') &&
        typeof node.props.onPress === 'function'
    ).props.accessibilityLabel as string;

    press(renderer, playLabel);
    press(renderer, 'Filmes e TV');

    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(lastPreviewDeck()).toBeNull();
  });
});
