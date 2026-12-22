import * as ScreenOrientation from 'expo-screen-orientation';

import {
  INITIAL_POSTURE_STABILITY,
  LIVE_ROUND_PORTRAIT_STABILITY_MS,
  readPostureFromGravity,
  screenLockForPosture,
  screenLockForSide,
  stepPosture,
  type PostureStability,
} from '../lib/device-posture';

const STABLE_MS = { portrait: 300, landscape: 120 };

function feed(
  state: PostureStability,
  reading: ReturnType<typeof readPostureFromGravity>,
  now: number
) {
  return stepPosture(state, reading, now, STABLE_MS);
}

const LEFT = { posture: 'landscape', side: 'top-left' } as const;
const RIGHT = { posture: 'landscape', side: 'top-right' } as const;
const UP = { posture: 'portrait', side: null } as const;
const UNSURE = { posture: 'unknown', side: null } as const;

describe('estabilidade da posição', () => {
  test('só muda depois de firme pelo tempo mínimo', () => {
    let step = feed(INITIAL_POSTURE_STABILITY, LEFT, 0);
    expect(step.changed).toBeNull();

    step = feed(step.state, LEFT, 100);
    expect(step.changed).toBeNull();

    step = feed(step.state, LEFT, 130);
    expect(step.changed).toBe('top-left');
    expect(step.state.current).toBe('top-left');
  });

  test('em pé pede mais tempo que deitado', () => {
    let step = feed({ current: 'top-left', candidate: null, since: 0 }, UP, 0);
    step = feed(step.state, UP, 200);
    expect(step.changed).toBeNull();

    step = feed(step.state, UP, 310);
    expect(step.changed).toBe('portrait');
  });

  test('leitura indecisa zera a candidata e não muda nada', () => {
    let step = feed({ current: 'portrait', candidate: null, since: 0 }, LEFT, 0);
    step = feed(step.state, UNSURE, 60);
    step = feed(step.state, LEFT, 100);
    step = feed(step.state, LEFT, 150);

    expect(step.changed).toBeNull();
    expect(step.state.current).toBe('portrait');
  });

  test('virar o celular de ponta-cabeça na testa troca o lado da tela', () => {
    let step = feed({ current: 'top-left', candidate: null, since: 0 }, RIGHT, 0);
    step = feed(step.state, RIGHT, 130);

    expect(step.changed).toBe('top-right');
  });

  test('a mesma posição não dispara de novo', () => {
    const step = feed({ current: 'top-left', candidate: null, since: 0 }, LEFT, 500);

    expect(step.changed).toBeNull();
  });
});

describe('posição do celular pela gravidade (não depende da trava de rotação)', () => {
  test.each([
    ['em pé', { x: 0, y: -1, z: 0 }, { posture: 'portrait', side: null }],
    ['de cabeça para baixo', { x: 0.05, y: 0.98, z: 0.1 }, { posture: 'portrait', side: null }],
    ['deitado com o topo à esquerda', { x: -1, y: 0, z: 0 }, { posture: 'landscape', side: 'top-left' }],
    ['deitado com o topo à direita', { x: 0.98, y: 0.1, z: 0.1 }, { posture: 'landscape', side: 'top-right' }],
    ['na testa, inclinando para acertar', { x: -0.6, y: 0.05, z: 0.8 }, { posture: 'landscape', side: 'top-left' }],
  ])('%s', (_label, gravity, expected) => {
    expect(readPostureFromGravity(gravity)).toEqual(expected);
  });

  test.each([
    ['aceno forte na testa', { x: -0.3, y: 0, z: 0.95 }],
    ['inclinado a 45°', { x: -0.7, y: -0.7, z: 0 }],
    ['deitado na mesa', { x: 0, y: 0, z: -1 }],
  ])('%s: não decide (mantém a posição atual)', (_label, gravity) => {
    expect(readPostureFromGravity(gravity)).toEqual({ posture: 'unknown', side: null });
  });

  test('a tela gira para o lado em que o topo do celular está', () => {
    expect(screenLockForSide('top-left')).toBe(ScreenOrientation.OrientationLock.LANDSCAPE_RIGHT);
    expect(screenLockForSide('top-right')).toBe(ScreenOrientation.OrientationLock.LANDSCAPE_LEFT);
  });
});

describe('trava da tela por plataforma', () => {
  test('iOS: trava no lado do topo, e em pé quando está em pé', () => {
    expect(screenLockForPosture('ios', 'top-left')).toBe(
      ScreenOrientation.OrientationLock.LANDSCAPE_RIGHT
    );
    expect(screenLockForPosture('ios', 'top-right')).toBe(
      ScreenOrientation.OrientationLock.LANDSCAPE_LEFT
    );
    expect(screenLockForPosture('ios', 'portrait')).toBe(
      ScreenOrientation.OrientationLock.PORTRAIT_UP
    );
  });

  test('Android: deitado trava em paisagem (o sistema escolhe o lado), em pé libera', () => {
    // LANDSCAPE vira SENSOR_LANDSCAPE no Android: gira entre os dois lados deitados, nunca
    // para em pé, então uma inclinação forte ao passar não vira a tela no meio da rodada.
    expect(screenLockForPosture('android', 'top-left')).toBe(
      ScreenOrientation.OrientationLock.LANDSCAPE
    );
    expect(screenLockForPosture('android', 'top-right')).toBe(
      ScreenOrientation.OrientationLock.LANDSCAPE
    );
    expect(screenLockForPosture('android', 'portrait')).toBe(
      ScreenOrientation.OrientationLock.ALL
    );
  });
});

describe('pausa só com o celular em pé de verdade durante a rodada', () => {
  const LIVE_MS = { portrait: LIVE_ROUND_PORTRAIT_STABILITY_MS, landscape: 120 };

  test('em pé por menos de 1 s depois de passar não pausa', () => {
    let step = stepPosture({ current: 'top-left', candidate: null, since: 0 }, UP, 0, LIVE_MS);
    step = stepPosture(step.state, UP, 900, LIVE_MS);
    expect(step.changed).toBeNull();

    step = stepPosture(step.state, LEFT, 1000, LIVE_MS);
    expect(step.changed).toBeNull();
    expect(step.state.current).toBe('top-left');
  });

  test('levantar o celular para sair ainda pausa', () => {
    let step = stepPosture({ current: 'top-left', candidate: null, since: 0 }, UP, 0, LIVE_MS);
    step = stepPosture(step.state, UP, LIVE_ROUND_PORTRAIT_STABILITY_MS, LIVE_MS);

    expect(step.changed).toBe('portrait');
  });

  test('pede mais tempo em pé que fora da rodada', () => {
    expect(LIVE_ROUND_PORTRAIT_STABILITY_MS).toBeGreaterThan(STABLE_MS.portrait);
  });
});
