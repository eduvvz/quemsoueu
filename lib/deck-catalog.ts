import {
  categories,
  categoryRequiresUnlock,
  DAY_MS,
  getFreeTodayCategoryId,
  ROTATION_UTC_OFFSET_MS,
  type Category,
} from '@/lib/category-access';
import type { CategoryItem } from '@/lib/category-items';

export type UnlockState = 'free' | 'ad_session' | 'pass_24h' | 'lifetime' | 'locked';

export type DeckTile = {
  category: Category;
  emoji: string;
  isDeckOfDay: boolean;
  isLocked: boolean;
  /** Rounds left on a deck unlocked by a rewarded ad; null for any other state. */
  adRoundsLeft: number | null;
};

export const MIX_EMOJI = '🎲';

const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const MIX_SAMPLE_DECKS = 3;

/** Every deck in catalog order, with what the player can do with it right now. */
export function buildDeckTiles(
  now: number,
  getUnlockState: (categoryId: string, requiresUnlock: boolean) => UnlockState,
  adSessionUnlocks: Record<string, { roundsRemaining: number }>
): DeckTile[] {
  const deckOfDayId = getFreeTodayCategoryId(now);

  return categories.map((category) => {
    const state = getUnlockState(category.id, categoryRequiresUnlock(category, now));

    return {
      category,
      emoji: category.emoji,
      isDeckOfDay: category.id === deckOfDayId,
      isLocked: state === 'locked',
      adRoundsLeft:
        state === 'ad_session' ? (adSessionUnlocks[category.id]?.roundsRemaining ?? null) : null,
    };
  });
}

export function getDeckOfDay(tiles: DeckTile[]) {
  return tiles.find((tile) => tile.isDeckOfDay) ?? null;
}

/**
 * Decks "Misturar tudo" plays, in catalog order: every deck the player can open, except
 * decks unlocked by an ad. Each round played with a deck spends one of its ad rounds, so
 * mixing them in would use up rounds the player never chose to spend.
 */
export function getMixCategoryIds(tiles: DeckTile[]) {
  return tiles
    .filter((tile) => !tile.isLocked && tile.adRoundsLeft === null)
    .map((tile) => tile.category.id);
}

function shuffle<T>(items: T[], random: () => number) {
  const shuffled = [...items];

  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }

  return shuffled;
}

/** Preview cards: cards the player has not seen yet come first, never the same card twice. */
export function pickSampleCards(
  items: CategoryItem[],
  seenIds: Set<string>,
  count: number,
  random: () => number = Math.random
) {
  const unseen = items.filter((item) => !seenIds.has(item.id));
  const seen = items.filter((item) => seenIds.has(item.id));

  return [...shuffle(unseen, random), ...shuffle(seen, random)].slice(0, count);
}

/** "Misturar tudo" preview: one card from each of 3 random unlocked decks. */
export function pickMixSampleCards(
  tiles: DeckTile[],
  itemsFor: (categoryId: string) => CategoryItem[],
  seenFor: (categoryId: string) => Set<string>,
  random: () => number = Math.random
) {
  return shuffle(getMixCategoryIds(tiles), random)
    .slice(0, MIX_SAMPLE_DECKS)
    .flatMap((categoryId) => pickSampleCards(itemsFor(categoryId), seenFor(categoryId), 1, random));
}

/** Time until the deck of the day changes (midnight in Brasília). */
export function msUntilNextRotation(now: number) {
  const shifted = now + ROTATION_UTC_OFFSET_MS;

  return (Math.floor(shifted / DAY_MS) + 1) * DAY_MS - shifted;
}

/** "6h" from one hour up, rounded up; otherwise "12min", never less than 1min. */
export function formatTimeLeft(ms: number) {
  if (ms >= HOUR_MS) {
    return `${Math.ceil(ms / HOUR_MS)}h`;
  }

  return `${Math.max(1, Math.ceil(ms / MINUTE_MS))}min`;
}
