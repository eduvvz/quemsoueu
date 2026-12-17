import { INITIAL_TILT_STATE, readTilt, TiltState } from '../lib/tilt';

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
