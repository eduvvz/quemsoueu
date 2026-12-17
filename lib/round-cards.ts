/** One answered card in a round, in the order it was answered (shown on the result screen). */
export type RoundCard = { name: string; result: 'correct' | 'pass' };

export function addRoundCard(cards: RoundCard[], name: string, result: RoundCard['result']) {
  return [...cards, { name, result }];
}

export function summarizeRoundCards(cards: RoundCard[]) {
  const correct = cards.filter((card) => card.result === 'correct').length;

  return { correct, passes: cards.length - correct };
}
