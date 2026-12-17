import { act, create, type ReactTestRenderer } from 'react-test-renderer';

import { PracticeDoneOverlay } from '../components/PracticeDoneOverlay';
import { i18n } from '../lib/i18n';

beforeAll(() => {
  i18n.locale = 'pt';
});

describe('Pronto! Agora vale', () => {
  test('avisa que o treino acabou e que a rodada vai valer', () => {
    let renderer!: ReactTestRenderer;
    act(() => {
      renderer = create(<PracticeDoneOverlay />);
    });
    const shown = renderer.root
      .findAll((node) => typeof node.props.children === 'string')
      .map((node) => node.props.children as string);

    expect(shown).toEqual(
      expect.arrayContaining(['Treino concluído', 'Pronto! Agora vale', 'A rodada começa em 3…'])
    );
    expect(
      renderer.root.findAll((node) => node.props.accessibilityRole === 'alert').length
    ).toBeGreaterThan(0);
    act(() => renderer.unmount());
  });
});
