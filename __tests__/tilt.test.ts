import { armTilt, INITIAL_TILT_STATE, readTilt, TiltState } from '../lib/tilt';

const ios = (z: number) => ({ x: 0, y: 0, z });

describe('readTilt', () => {
  it('não dispara sem antes passar pelo neutro', () => {
    const r = readTilt(ios(0.9), INITIAL_TILT_STATE, 1000, 'ios');
    expect(r.action).toBeNull();
  });

  it('abaixar a cabeça acerta', () => {
    const armed = readTilt(ios(0), INITIAL_TILT_STATE, 500, 'ios').state;
    const r = readTilt(ios(0.7), armed, 1000, 'ios');
    expect(r.action).toBe('correct');
    expect(r.state.ready).toBe(false);
  });

  it('levantar a cabeça passa', () => {
    const armed = readTilt(ios(0), INITIAL_TILT_STATE, 500, 'ios').state;
    expect(readTilt(ios(-0.7), armed, 1000, 'ios').action).toBe('pass');
  });

  it('balanço leve não dispara', () => {
    const a = readTilt(ios(0), INITIAL_TILT_STATE, 500, 'ios');
    const b = readTilt(ios(0.4), a.state, 1000, 'ios');
    const c = readTilt(ios(-0.4), b.state, 1500, 'ios');
    expect([a.action, b.action, c.action]).toEqual([null, null, null]);
  });

  it('não repete sem voltar ao neutro', () => {
    const armed = readTilt(ios(0), INITIAL_TILT_STATE, 500, 'ios').state;
    const fired = readTilt(ios(0.7), armed, 1000, 'ios');
    expect(readTilt(ios(0.8), fired.state, 2000, 'ios').action).toBeNull();
  });

  it('respeita cooldown de 500 ms', () => {
    let s: TiltState = readTilt(ios(0), INITIAL_TILT_STATE, 500, 'ios').state;
    const fired = readTilt(ios(0.7), s, 1000, 'ios');
    expect(fired.action).toBe('correct');
    s = readTilt(ios(0), fired.state, 1100, 'ios').state;
    const early = readTilt(ios(0.7), s, 1400, 'ios');
    expect(early.action).toBeNull();
    s = readTilt(ios(0), early.state, 1450, 'ios').state;
    expect(readTilt(ios(0.7), s, 1600, 'ios').action).toBe('correct');
  });

  it('android usa sinal invertido', () => {
    const armed = readTilt(ios(0), INITIAL_TILT_STATE, 500, 'android').state;
    expect(readTilt(ios(-0.7), armed, 1000, 'android').action).toBe('correct');
  });

  it('ignora x e y', () => {
    const armed = readTilt(ios(0), INITIAL_TILT_STATE, 500, 'ios').state;
    const r = readTilt({ x: 0.9, y: -0.9, z: 0.05 }, armed, 1000, 'ios');
    expect(r.action).toBeNull();
  });
});

describe('armTilt', () => {
  const fired: TiltState = { ready: false, lastTriggerAt: 1234 };

  it('arma no neutro', () => {
    expect(armTilt(ios(0.1), fired, 'ios')).toEqual({ ready: true, lastTriggerAt: 1234 });
    expect(armTilt(ios(-0.14), fired, 'ios').ready).toBe(true);
  });

  it('não arma fora do neutro', () => {
    expect(armTilt(ios(0.3), fired, 'ios')).toBe(fired);
    expect(armTilt(ios(-0.9), fired, 'ios')).toBe(fired);
  });

  it('nunca muda lastTriggerAt', () => {
    for (const z of [-1, -0.7, -0.1, 0, 0.1, 0.7, 1]) {
      expect(armTilt(ios(z), fired, 'ios').lastTriggerAt).toBe(1234);
      expect(armTilt(ios(z), fired, 'android').lastTriggerAt).toBe(1234);
    }
  });

  it('android: arma no neutro e o gesto seguinte respeita o sinal invertido', () => {
    expect(armTilt(ios(0.7), fired, 'android')).toBe(fired);
    const armed = armTilt(ios(0.05), fired, 'android');
    expect(armed.ready).toBe(true);
    expect(readTilt(ios(-0.7), armed, 2000, 'android').action).toBe('correct');
    expect(readTilt(ios(0.7), armed, 2000, 'android').action).toBe('pass');
  });

  it('armado durante o feedback, o próximo gesto dispara sem novo neutro', () => {
    const armed = armTilt(ios(0), fired, 'ios');
    expect(readTilt(ios(-0.7), armed, 2000, 'ios').action).toBe('pass');
  });
});
