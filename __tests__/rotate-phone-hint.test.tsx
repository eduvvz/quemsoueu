import { act, create, type ReactTestRenderer } from 'react-test-renderer';

import { RotatePhoneHint } from '../components/RotatePhoneHint';
import { i18n } from '../lib/i18n';

beforeAll(() => {
  i18n.locale = 'pt';
});

async function render(element: React.ReactElement) {
  let renderer!: ReactTestRenderer;
  await act(async () => {
    renderer = create(element);
  });
  return renderer;
}

function texts(renderer: ReactTestRenderer) {
  return renderer.root
    .findAll((node) => typeof node.props.children === 'string')
    .map((node) => node.props.children as string);
}

describe('aviso de girar o celular', () => {
  test('diz o que fazer em dois passos: de lado e na testa', async () => {
    const renderer = await render(<RotatePhoneHint />);

    expect(texts(renderer)).toEqual(
      expect.arrayContaining([
        'Vire o celular de lado',
        'Depois encoste na testa, com a tela virada para os amigos.',
        'De lado',
        'Na testa',
      ])
    );
    act(() => renderer.unmount());
  });

  test('o desenho do celular é decorativo para o leitor de tela', async () => {
    const renderer = await render(<RotatePhoneHint />);
    const phone = renderer.root.findByProps({ testID: 'rotate-phone-illustration' });

    expect(phone.props.accessibilityElementsHidden).toBe(true);
    expect(phone.props.importantForAccessibility).toBe('no-hide-descendants');
    act(() => renderer.unmount());
  });

  test('mostra o pular treino quando recebe a ação', async () => {
    const onSkip = jest.fn();
    const renderer = await render(<RotatePhoneHint skipLabel="Pular treino" onSkip={onSkip} />);
    const skip = renderer.root.find(
      (node) => node.props.accessibilityLabel === 'Pular treino' && typeof node.props.onPress === 'function'
    );

    act(() => skip.props.onPress());

    expect(onSkip).toHaveBeenCalledTimes(1);
    act(() => renderer.unmount());
  });
});
