import { StyleSheet } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';

import { GameButton } from '../components/ui/GameButton';

function findButton(renderer: ReactTestRenderer) {
  return renderer.root.findAll((node) => node.props.accessibilityRole === 'button')[0];
}

function render(element: React.ReactElement) {
  let renderer: ReactTestRenderer | undefined;
  act(() => {
    renderer = create(element);
  });
  return renderer!;
}

describe('GameButton', () => {
  test('chama onPress ao tocar', () => {
    const onPress = jest.fn();
    const renderer = render(<GameButton label="Jogar" onPress={onPress} />);

    act(() => {
      findButton(renderer).props.onPress?.();
    });

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test('não chama onPress quando disabled', () => {
    const onPress = jest.fn();
    const renderer = render(<GameButton label="Jogar" onPress={onPress} disabled />);
    const pressable = findButton(renderer);

    expect(pressable.props.disabled).toBe(true);
    act(() => {
      pressable.props.onPress?.();
    });
    expect(onPress).not.toHaveBeenCalled();
  });

  test('o rótulo fica numa linha só e encolhe para caber', () => {
    const renderer = render(<GameButton label="Siguiente jugador" onPress={() => {}} />);
    const label = renderer.root.findByProps({ children: 'Siguiente jugador' });

    expect(label.props.numberOfLines).toBe(1);
    expect(label.props.adjustsFontSizeToFit).toBe(true);
  });

  test('primário e secundário lado a lado têm a mesma altura total', () => {
    const flatten = (renderer: ReactTestRenderer) =>
      StyleSheet.flatten(findButton(renderer).props.style({ pressed: false }));
    const primary = flatten(render(<GameButton label="A" onPress={() => {}} />));
    const secondary = flatten(render(<GameButton variant="secondary" label="B" onPress={() => {}} />));

    expect(secondary.marginBottom ?? 0).toBe(primary.marginBottom ?? 0);
    expect(secondary.minHeight).toBe(primary.minHeight);
  });

  test('expõe papel de botão e o rótulo', () => {
    const renderer = render(<GameButton label="Próximo jogador" onPress={() => {}} />);
    const pressable = findButton(renderer);

    expect(pressable.props.accessibilityRole).toBe('button');
    expect(renderer.root.findByProps({ children: 'Próximo jogador' })).toBeTruthy();
  });
});
