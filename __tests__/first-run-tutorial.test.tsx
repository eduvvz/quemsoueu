import { act, create, type ReactTestRenderer } from 'react-test-renderer';

import { FirstRunTutorial } from '../components/FirstRunTutorial';
import { i18n } from '../lib/i18n';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

beforeAll(() => {
  i18n.locale = 'pt';
});

const mounted: ReactTestRenderer[] = [];

afterEach(() => {
  mounted.splice(0).forEach((renderer) => act(() => renderer.unmount()));
});

function render() {
  const onPractice = jest.fn();
  const onSkip = jest.fn();
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <FirstRunTutorial practiceCardCount={3} onPractice={onPractice} onSkip={onSkip} />
    );
  });
  mounted.push(renderer);
  return { renderer, onPractice, onSkip };
}

function texts(renderer: ReactTestRenderer) {
  return renderer.root
    .findAll((node) => typeof node.props.children === 'string')
    .map((node) => node.props.children as string);
}

function press(renderer: ReactTestRenderer, label: string) {
  const target = renderer.root.find(
    (node) => node.props.accessibilityLabel === label && typeof node.props.onPress === 'function'
  );
  act(() => target.props.onPress());
}

describe('tela Como jogar', () => {
  test('título e duas linhas curtas', () => {
    const { renderer } = render();

    expect(texts(renderer)).toEqual(
      expect.arrayContaining([
        'Como jogar',
        'Celular na testa, tela virada para os amigos.',
        'Acertou? Abaixe a cabeça. Não sabe? Levante.',
      ])
    );
  });

  test('treinar com 3 cartas e pular treino', () => {
    const { renderer, onPractice, onSkip } = render();

    press(renderer, 'Treinar com 3 cartas');
    press(renderer, 'Pular treino');

    expect(onPractice).toHaveBeenCalledTimes(1);
    expect(onSkip).toHaveBeenCalledTimes(1);
  });

  test('sem os textos longos de antes', () => {
    const shown = texts(render().renderer);

    expect(shown).not.toContain('Coloque o celular na testa, com a tela virada para os amigos.');
    expect(shown).not.toContain('Pular');
  });
});
