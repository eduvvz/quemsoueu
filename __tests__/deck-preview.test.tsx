import { act, create, type ReactTestRenderer } from 'react-test-renderer';

import { DeckPreviewContent, type DeckPreviewContentProps } from '../components/DeckPreviewSheet';
import { categories } from '../lib/category-access';
import { getCategoryItems } from '../lib/category-items';
import type { DeckTile } from '../lib/deck-catalog';
import { i18n } from '../lib/i18n';

beforeAll(() => {
  i18n.locale = 'pt';
});

jest.mock('@gorhom/bottom-sheet', () => ({
  BottomSheetModal: () => null,
  BottomSheetView: () => null,
  BottomSheetBackdrop: () => null,
}));

const fantasy = categories.find((category) => category.id === 'fantasy_creatures')!;

function tile(overrides: Partial<DeckTile> = {}): DeckTile {
  return {
    category: fantasy,
    emoji: fantasy.emoji,
    isDeckOfDay: false,
    isLocked: false,
    adRoundsLeft: null,
    ...overrides,
  };
}

function render(overrides: Partial<DeckPreviewContentProps> = {}) {
  const props: DeckPreviewContentProps = {
    deck: { kind: 'deck', tile: tile() },
    sampleCards: getCategoryItems(['fantasy_creatures']).slice(0, 3),
    totalCards: 50,
    roundSeconds: 90,
    isBusy: false,
    isAdLoading: false,
    adError: null,
    adCooldownRemainingMs: 0,
    canWatchAd: true,
    onPlay: jest.fn(),
    onWatchAdAndPlay: jest.fn(),
    onUnlockAll: jest.fn(),
    ...overrides,
  };
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(<DeckPreviewContent {...props} />);
  });
  return { renderer, props };
}

function buttons(renderer: ReactTestRenderer) {
  return renderer.root.findAll(
    (node) => node.props.accessibilityRole === 'button' && typeof node.type !== 'string'
  ).filter((node, index, all) => all.findIndex((other) => other.props.accessibilityLabel === node.props.accessibilityLabel) === index);
}

function button(renderer: ReactTestRenderer, label: string) {
  const found = buttons(renderer).find((node) => node.props.accessibilityLabel === label);
  if (!found) {
    throw new Error(`no button "${label}" in ${buttons(renderer).map((b) => b.props.accessibilityLabel)}`);
  }
  return found;
}

function texts(renderer: ReactTestRenderer) {
  return renderer.root
    .findAll((node) => typeof node.props.children === 'string')
    .map((node) => node.props.children as string);
}

function press(renderer: ReactTestRenderer, label: string) {
  act(() => {
    button(renderer, label).props.onPress?.();
  });
}

describe('prévia do deck', () => {
  test('deck liberado: Jogar com a duração e "+ N cartas"', () => {
    const { renderer, props } = render();

    press(renderer, 'Jogar · 90 s');

    expect(props.onPlay).toHaveBeenCalledTimes(1);
    expect(texts(renderer)).toContain('+ 47 cartas');
    expect(texts(renderer)).not.toContain('Liberar todos os decks');
  });

  test('deck liberado por anúncio mostra as rodadas restantes', () => {
    const { renderer } = render({ deck: { kind: 'deck', tile: tile({ adRoundsLeft: 3 }) } });

    expect(texts(renderer)).toContain('Liberado por mais 3 rodadas');
  });

  test('deck bloqueado: anúncio e Liberar todos', () => {
    const { renderer, props } = render({ deck: { kind: 'deck', tile: tile({ isLocked: true }) } });

    press(renderer, 'Ver 1 anúncio e jogar 5 rodadas');
    press(renderer, 'Liberar todos os decks');

    expect(props.onWatchAdAndPlay).toHaveBeenCalledTimes(1);
    expect(props.onUnlockAll).toHaveBeenCalledTimes(1);
    expect(texts(renderer)).not.toContain('Jogar · 90 s');
  });

  test('anúncio em espera: botão desabilitado com o tempo', () => {
    const { renderer, props } = render({
      deck: { kind: 'deck', tile: tile({ isLocked: true }) },
      canWatchAd: false,
      adCooldownRemainingMs: 133_000,
    });
    const adButton = button(renderer, 'Próximo anúncio em 2:13');

    expect(adButton.props.accessibilityState).toMatchObject({ disabled: true });
    press(renderer, 'Próximo anúncio em 2:13');
    expect(props.onWatchAdAndPlay).not.toHaveBeenCalled();
  });

  test('anúncio carregando: rótulo e botão desabilitado', () => {
    const { renderer } = render({
      deck: { kind: 'deck', tile: tile({ isLocked: true }) },
      isAdLoading: true,
    });

    expect(button(renderer, 'Carregando anúncio…').props.accessibilityState).toMatchObject({
      disabled: true,
    });
  });

  test('ocupado: Jogar não dispara de novo', () => {
    const { renderer, props } = render({ isBusy: true });

    press(renderer, 'Jogar · 90 s');

    expect(props.onPlay).not.toHaveBeenCalled();
  });

  test('erro do anúncio aparece na folha', () => {
    const { renderer } = render({
      deck: { kind: 'deck', tile: tile({ isLocked: true }) },
      adError: 'falhou',
    });

    expect(texts(renderer)).toContain('falhou');
  });

  test('Misturar tudo: título, descrição e Jogar', () => {
    const { renderer } = render({ deck: { kind: 'mix' } });

    expect(texts(renderer)).toEqual(
      expect.arrayContaining(['Misturar tudo', 'Cartas de todos os decks liberados para você.'])
    );
    expect(button(renderer, 'Jogar · 90 s')).toBeTruthy();
  });
});
