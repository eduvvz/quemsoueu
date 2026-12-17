/** Where the player is in the game screen; sent with `game_exited` to see where people give up. */
export type GameStage =
  | 'intro'
  | 'rotate'
  | 'countdown'
  | 'practice'
  | 'playing'
  | 'practice_done'
  | 'result'
  | 'starting';

export type GameStageFlags = {
  isFirstRunIntroVisible: boolean;
  isFinished: boolean;
  isPracticeDoneVisible: boolean;
  isOrientationBlocked: boolean;
  isResumeCountingDown: boolean;
  isRoundActive: boolean;
  isPracticeRound: boolean;
};

export function getGameStage(flags: GameStageFlags): GameStage {
  if (flags.isFirstRunIntroVisible) {
    return 'intro';
  }

  if (flags.isFinished) {
    return 'result';
  }

  if (flags.isPracticeDoneVisible) {
    return 'practice_done';
  }

  if (!flags.isRoundActive) {
    return 'starting';
  }

  // The 3-2-1 waits on the rotate screen while the phone is upright: that is where they are.
  if (flags.isOrientationBlocked) {
    return 'rotate';
  }

  if (flags.isResumeCountingDown) {
    return 'countdown';
  }

  return flags.isPracticeRound ? 'practice' : 'playing';
}
