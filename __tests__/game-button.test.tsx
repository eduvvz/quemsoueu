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

  test('expõe papel de botão e o rótulo', () => {
    const renderer = render(<GameButton label="Próximo jogador" onPress={() => {}} />);
    const pressable = findButton(renderer);

    expect(pressable.props.accessibilityRole).toBe('button');
    expect(renderer.root.findByProps({ children: 'Próximo jogador' })).toBeTruthy();
  });
});
