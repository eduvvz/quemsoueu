import { act, create, type ReactTestRenderer } from 'react-test-renderer';

import { categories } from '../lib/category-access';
import { i18n } from '../lib/i18n';

const mockPush = jest.fn();
const mockCapture = jest.fn();
const mockPreviewProps: { deck: unknown }[] = [];
let mockIsPremium = false;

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

jest.mock('@/lib/posthog', () => ({
  getPostHogClient: () => ({ capture: (...args: unknown[]) => mockCapture(...args) }),
}));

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
  monetizationConfig: { free: { sessionRoundsPerAd: 5 } },
  useMonetization: () => ({
    adCooldownRemainingMs: 0,
    adSessionUnlocks: {},
    canWatchRewardedAd: () => true,
    getCategoryUnlockState: (_id: string, requiresUnlock: boolean) => {
      if (mockIsPremium) {
        return 'lifetime';
      }

      return requiresUnlock ? 'locked' : 'free';
    },
    hasActivePass: false,
    isPremiumUser: mockIsPremium,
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
  mockCapture.mockClear();
  mockPreviewProps.length = 0;
  mockIsPremium = false;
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

const AD_DECK_A11Y = /, liberar com anúncio$/;

function adDeckLabels(renderer: ReactTestRenderer) {
  return renderer.root
    .findAll(
      (node) =>
        typeof node.props.accessibilityLabel === 'string' &&
        AD_DECK_A11Y.test(node.props.accessibilityLabel) &&
        typeof node.props.onPress === 'function'
    )
    .map((node) => node.props.accessibilityLabel as string);
}

/** How many times a text shows up on screen. */
function countText(renderer: ReactTestRenderer, text: string) {
  return JSON.stringify(renderer.toJSON()).split(JSON.stringify(text)).length - 1;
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

  test('decks premium mostram o selo de anúncio em vez do cadeado', async () => {
    const renderer = await render();
    const adDecks = adDeckLabels(renderer);
    // Every premium deck but the deck of the day, which is free today.
    const lockedCount = categories.filter((category) => category.isPremium).length - 1;

    expect(new Set(adDecks).size).toBe(lockedCount);
    expect(countText(renderer, '📺 Anúncio')).toBe(lockedCount);
    expect(countText(renderer, '🔒')).toBe(0);
  });

  test('a dica de anúncio aparece acima da grade para quem não é premium', async () => {
    const renderer = await render();

    expect(countText(renderer, '📺 Decks com anúncio: veja 1 e jogue 5 rodadas')).toBe(1);
  });

  test('premium não vê selo nem dica de anúncio', async () => {
    mockIsPremium = true;
    const renderer = await render();

    expect(adDeckLabels(renderer)).toHaveLength(0);
    expect(countText(renderer, '📺 Anúncio')).toBe(0);
    expect(countText(renderer, '📺 Decks com anúncio: veja 1 e jogue 5 rodadas')).toBe(0);
  });

  test('abrir um deck de anúncio registra que ele tinha o selo', async () => {
    const renderer = await render();

    press(renderer, adDeckLabels(renderer)[0]);

    expect(mockCapture).toHaveBeenCalledWith(
      'deck_preview_opened',
      expect.objectContaining({ is_locked: true, has_ad_badge: true })
    );
  });
});
