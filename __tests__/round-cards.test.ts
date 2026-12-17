import { addRoundCard, summarizeRoundCards, type RoundCard } from '../lib/round-cards';

describe('round cards', () => {
  test('addRoundCard mantém a ordem e não altera a lista recebida', () => {
    const first: RoundCard[] = [];
    const second = addRoundCard(first, 'Pikachu', 'correct');
    const third = addRoundCard(second, 'Shrek', 'pass');

    expect(first).toEqual([]);
    expect(second).toEqual([{ name: 'Pikachu', result: 'correct' }]);
    expect(third).toEqual([
      { name: 'Pikachu', result: 'correct' },
      { name: 'Shrek', result: 'pass' },
    ]);
  });

  test('rodada sem cartas resume em zero', () => {
    expect(summarizeRoundCards([])).toEqual({ correct: 0, passes: 0 });
  });

  test('conta acertos e passes de uma lista mista', () => {
    const cards: RoundCard[] = [
      { name: 'A', result: 'correct' },
      { name: 'B', result: 'pass' },
      { name: 'C', result: 'correct' },
    ];

    expect(summarizeRoundCards(cards)).toEqual({ correct: 2, passes: 1 });
  });
});
