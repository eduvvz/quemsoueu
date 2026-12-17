import { getGameStage, type GameStageFlags } from '../lib/game-stage';

const IDLE: GameStageFlags = {
  isFirstRunIntroVisible: false,
  isFinished: false,
  isPracticeDoneVisible: false,
  isOrientationBlocked: false,
  isResumeCountingDown: false,
  isRoundActive: false,
  isPracticeRound: false,
};

describe('etapa da partida quando a pessoa sai', () => {
  test.each<[string, Partial<GameStageFlags>, string]>([
    ['tela Como jogar', { isFirstRunIntroVisible: true }, 'intro'],
    ['presa na tela de girar', { isRoundActive: true, isOrientationBlocked: true }, 'rotate'],
    ['na contagem 3-2-1', { isRoundActive: true, isResumeCountingDown: true }, 'countdown'],
    ['jogando o treino', { isRoundActive: true, isPracticeRound: true }, 'practice'],
    ['jogando a rodada', { isRoundActive: true }, 'playing'],
    ['no Pronto! Agora vale', { isRoundActive: true, isPracticeDoneVisible: true }, 'practice_done'],
    ['no resultado', { isRoundActive: true, isFinished: true }, 'result'],
    ['antes de qualquer coisa', {}, 'starting'],
  ])('%s', (_label, flags, stage) => {
    expect(getGameStage({ ...IDLE, ...flags })).toBe(stage);
  });

  test('tela de girar vence a contagem (a contagem fica parada ali)', () => {
    expect(
      getGameStage({ ...IDLE, isRoundActive: true, isOrientationBlocked: true, isResumeCountingDown: true })
    ).toBe('rotate');
  });
});
