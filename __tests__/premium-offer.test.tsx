import { act, create, type ReactTestRenderer } from 'react-test-renderer';

import { i18n } from '../lib/i18n';

const mockSheetProps: Record<string, unknown>[] = [];
let mockIsPremiumUser = false;
const mockCapture = jest.fn();

jest.mock('@gorhom/bottom-sheet', () => {
  const { forwardRef, useImperativeHandle } = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');

  return {
    BottomSheetModal: forwardRef(
      (props: { children: unknown }, ref: unknown) => {
        mockSheetProps.push(props);
        useImperativeHandle(ref, () => ({ present: () => {}, dismiss: () => {} }));
        return props.children;
      }
    ),
    BottomSheetScrollView: ({ children }: { children: unknown }) => <View>{children}</View>,
    BottomSheetView: ({ children }: { children: unknown }) => <View>{children}</View>,
    BottomSheetBackdrop: () => null,
  };
});

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('@/lib/posthog', () => ({ getPostHogClient: () => ({ capture: mockCapture }) }));

jest.mock('@/lib/monetization', () => ({
  ...jest.requireActual('@/lib/monetization'),
  useMonetization: () => ({ isPremiumUser: mockIsPremiumUser }),
}));

// eslint-disable-next-line import/first
import { PremiumOfferModal } from '../components/PremiumOfferModal';

beforeAll(() => {
  i18n.locale = 'pt';
});

beforeEach(() => {
  mockSheetProps.length = 0;
  mockIsPremiumUser = false;
  mockCapture.mockClear();
});

function render(overrides: Partial<Parameters<typeof PremiumOfferModal>[0]> = {}) {
  const props = {
    visible: true,
    adCooldownRemainingMs: 0,
    canWatchAd: true,
    pass24hPrice: 'R$ 9,90',
    lifetimePrice: 'R$ 99,90',
    onClose: jest.fn(),
    onOpenCustomerCenter: jest.fn(),
    onOpenRevenueCatPaywall: jest.fn(),
    onRestorePurchases: jest.fn(),
    onWatchAdToUnlockSession: jest.fn(),
    onUnlock24hPass: jest.fn(),
    onUnlockLifetime: jest.fn(),
    ...overrides,
  };
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(<PremiumOfferModal {...props} />);
  });
  return { renderer, props };
}

function texts(renderer: ReactTestRenderer) {
  return renderer.root
    .findAll((node) => typeof node.props.children === 'string')
    .map((node) => node.props.children as string);
}

function pressByLabel(renderer: ReactTestRenderer, pattern: RegExp) {
  const target = renderer.root.find(
    (node) =>
      typeof node.props.accessibilityLabel === 'string' &&
      pattern.test(node.props.accessibilityLabel) &&
      typeof node.props.onPress === 'function'
  );
  act(() => {
    target.props.onPress();
  });
}

describe('paywall sem rolagem', () => {
  test('a folha tem o tamanho do conteúdo, sem alturas fixas', () => {
    render();
    const sheet = mockSheetProps[mockSheetProps.length - 1];

    expect(sheet.enableDynamicSizing).toBe(true);
    expect(sheet.snapPoints).toBeUndefined();
  });

  test('cada opção é uma linha com rótulo, uma frase e o preço', () => {
    const { renderer } = render();
    const shown = texts(renderer);

    expect(shown).toEqual(
      expect.arrayContaining(['Pass 24h', 'Tudo liberado hoje', 'R$ 9,90'])
    );
    expect(shown).toEqual(
      expect.arrayContaining(['Para sempre', 'Pague uma vez', 'R$ 99,90'])
    );
  });

  test('sem textos longos que empurram as opções para fora da tela', () => {
    const { renderer } = render();
    const shown = texts(renderer);

    expect(shown).not.toContain(i18n.t('app.premium.subtitle', { locale: 'pt' }));
    expect(shown).not.toContain('Ver ofertas');
    expect(shown).not.toContain('Gerenciar');
  });

  test('restaurar compras e agora não continuam visíveis', () => {
    const { renderer } = render();

    expect(texts(renderer)).toEqual(expect.arrayContaining(['Restaurar compras', 'Agora não']));
  });

  test('quem já é premium vê gerenciar compras', () => {
    mockIsPremiumUser = true;
    const { renderer } = render();

    expect(texts(renderer)).toContain('Gerenciar');
  });

  test('tocar numa opção compra aquela opção', () => {
    const { renderer, props } = render();

    pressByLabel(renderer, /^Pass 24h/);
    pressByLabel(renderer, /^Para sempre/);

    expect(props.onUnlock24hPass).toHaveBeenCalledTimes(1);
    expect(props.onUnlockLifetime).toHaveBeenCalledTimes(1);
  });
});

describe('survey "por que não agora?" e compra em andamento', () => {
  function lastSheet() {
    return mockSheetProps[mockSheetProps.length - 1] as {
      enablePanDownToClose?: boolean;
      onDismiss: () => void;
    };
  }

  function capturedEvents() {
    return mockCapture.mock.calls.map(([event]) => event as string);
  }

  function notNowButton(renderer: ReactTestRenderer) {
    return renderer.root.find(
      (node) => node.props.label === 'Agora não' && typeof node.props.onPress === 'function'
    );
  }

  test('fechar sem comprar dispara o survey', () => {
    render();

    act(() => lastSheet().onDismiss());

    expect(capturedEvents()).toEqual(['paywall_dismissed', 'paywall_declined']);
  });

  test('durante a compra o paywall não fecha por arrasto nem pelo Agora não', () => {
    const { renderer } = render({ isPurchaseLoading: true });

    expect(lastSheet().enablePanDownToClose).toBe(false);
    expect(notNowButton(renderer).props.disabled).toBe(true);
  });

  test('se fechar com a compra em andamento, não dispara o survey', () => {
    render({ isPurchaseLoading: true });

    act(() => lastSheet().onDismiss());

    expect(capturedEvents()).toEqual(['paywall_dismissed']);
    expect(mockCapture).toHaveBeenCalledWith(
      'paywall_dismissed',
      expect.objectContaining({ purchase_pending: true })
    );
  });
});
