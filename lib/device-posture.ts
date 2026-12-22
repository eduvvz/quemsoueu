import * as ScreenOrientation from 'expo-screen-orientation';

/**
 * Phone posture read straight from gravity (accelerometer, in g). iOS's UIDevice orientation
 * (what DeviceMotion reports) stays "portrait" while the player has Portrait Orientation Lock
 * on, so a round could never start: gravity works whatever that setting is.
 */
export type Posture = 'portrait' | 'landscape' | 'unknown';

/** Which way the top of the phone points while it lies on its side. */
export type LandscapeSide = 'top-left' | 'top-right';

export type PostureReading = { posture: Posture; side: LandscapeSide | null };

/** Gravity on an axis below this is too weak to say which way the phone is held. */
export const POSTURE_MIN_G = 0.55;
/** The dominant axis must beat the other one by this much (no flapping at ~45°). */
export const POSTURE_MARGIN_G = 0.2;

const UNKNOWN: PostureReading = { posture: 'unknown', side: null };

export function readPostureFromGravity({ x, y }: { x: number; y: number; z: number }): PostureReading {
  const absX = Math.abs(x);
  const absY = Math.abs(y);

  if (absX >= POSTURE_MIN_G && absX - absY >= POSTURE_MARGIN_G) {
    return { posture: 'landscape', side: x < 0 ? 'top-left' : 'top-right' };
  }

  if (absY >= POSTURE_MIN_G && absY - absX >= POSTURE_MARGIN_G) {
    return { posture: 'portrait', side: null };
  }

  // Lying flat, a deep nod on the forehead or a diagonal: keep the current posture.
  return UNKNOWN;
}

/** A settled posture: upright, or on its side with the top to one side. */
export type PostureKey = 'portrait' | LandscapeSide;

export type PostureStability = {
  current: PostureKey | null;
  candidate: PostureKey | null;
  since: number;
};

export const INITIAL_POSTURE_STABILITY: PostureStability = {
  current: null,
  candidate: null,
  since: 0,
};

/**
 * A new posture is accepted only after it held for `stableMs` (longer for portrait, so
 * lowering the phone for a second mid-round doesn't pause the game). An undecided reading
 * drops the candidate. `changed` is the posture accepted by this sample, if any.
 */
export function stepPosture(
  state: PostureStability,
  reading: PostureReading,
  now: number,
  stableMs: { portrait: number; landscape: number }
): { state: PostureStability; changed: PostureKey | null } {
  if (reading.posture === 'unknown') {
    return { state: { ...state, candidate: null }, changed: null };
  }

  const key: PostureKey = reading.posture === 'portrait' ? 'portrait' : reading.side!;

  if (key === state.current) {
    return { state: { ...state, candidate: null }, changed: null };
  }

  if (key !== state.candidate) {
    return { state: { ...state, candidate: key, since: now }, changed: null };
  }

  const threshold = key === 'portrait' ? stableMs.portrait : stableMs.landscape;

  if (now - state.since < threshold) {
    return { state, changed: null };
  }

  return { state: { current: key, candidate: null, since: now }, changed: key };
}

/**
 * How long the phone must stay upright before a round in play pauses. Passing a card
 * (screen toward the ceiling) and placing the phone on the forehead read as "upright" for
 * a moment; at 300 ms those blips paused about 3% of passes. Lifting the phone to quit
 * still pauses, a bit later.
 */
export const LIVE_ROUND_PORTRAIT_STABILITY_MS = 1200;

/**
 * Interface orientation that keeps the screen upright for the player's friends. Interface
 * orientations are named after the home-button side, the opposite of the device's top.
 */
export function screenLockForSide(side: LandscapeSide) {
  return side === 'top-left'
    ? ScreenOrientation.OrientationLock.LANDSCAPE_RIGHT
    : ScreenOrientation.OrientationLock.LANDSCAPE_LEFT;
}

/**
 * Screen lock for a settled posture. iOS turns the screen to the exact side (its sensor
 * axes are known). On Android the side is left to the system: LANDSCAPE maps to
 * SENSOR_LANDSCAPE, which flips between the two landscape sides but never to portrait, so
 * a deep tilt mid-round can't turn the screen. Upright, ALL lets the screen follow the phone.
 */
export function screenLockForPosture(platform: 'ios' | 'android', key: PostureKey) {
  if (platform === 'android') {
    return key === 'portrait'
      ? ScreenOrientation.OrientationLock.ALL
      : ScreenOrientation.OrientationLock.LANDSCAPE;
  }

  return key === 'portrait'
    ? ScreenOrientation.OrientationLock.PORTRAIT_UP
    : screenLockForSide(key);
}
