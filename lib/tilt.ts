export type TiltAction = 'correct' | 'pass';

export type TiltState = { ready: boolean; lastTriggerAt: number };

export const TILT_NEUTRAL_THRESHOLD = 0.14;
export const TILT_TRIGGER_THRESHOLD = 0.58;
export const TILT_COOLDOWN_MS = 500;

export const INITIAL_TILT_STATE: TiltState = { ready: false, lastTriggerAt: 0 };

// Sinal de z quando a tela aponta para o chão (cabeça abaixada).
// Valor deduzido, não medido: no iOS, tela para o chão -> z positivo; no
// Android o expo-sensors não inverte o eixo -> z negativo. Precisa de
// confirmação no aparelho.
export const DOWN_SIGN: Record<'ios' | 'android', 1 | -1> = {
  ios: 1,
  android: -1,
};

export function readTilt(
  sample: { x: number; y: number; z: number },
  state: TiltState,
  now: number,
  platform: 'ios' | 'android'
): { action: TiltAction | null; state: TiltState } {
  const pitch = sample.z * DOWN_SIGN[platform];
  const abs = Math.abs(pitch);

  if (abs <= TILT_NEUTRAL_THRESHOLD) {
    return { action: null, state: { ...state, ready: true } };
  }

  if (
    state.ready &&
    abs >= TILT_TRIGGER_THRESHOLD &&
    now - state.lastTriggerAt >= TILT_COOLDOWN_MS
  ) {
    return {
      action: pitch > 0 ? 'correct' : 'pass',
      state: { ready: false, lastTriggerAt: now },
    };
  }

  return { action: null, state };
}

// Só arma (nunca dispara): usado enquanto o flash de feedback está na tela, que é
// justamente quando a cabeça volta ao repouso. Sem isso o próximo gesto não arma.
export function armTilt(
  sample: { x: number; y: number; z: number },
  state: TiltState,
  platform: 'ios' | 'android'
): TiltState {
  const pitch = sample.z * DOWN_SIGN[platform];

  if (Math.abs(pitch) <= TILT_NEUTRAL_THRESHOLD) {
    return { ...state, ready: true };
  }

  return state;
}
