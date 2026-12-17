import categoriesData from '@/assets/categories/categories.json';

export type Category = (typeof categoriesData)[number];

export const DAY_MS = 24 * 60 * 60 * 1000;
// The daily rotation flips at midnight in Brasília (UTC-3, no DST since 2019), the
// main market. A fixed offset keeps it the same category for every player at any
// moment, wherever they are.
export const ROTATION_UTC_OFFSET_MS = -3 * 60 * 60 * 1000;

export const categories: Category[] = [...categoriesData].sort(
  (first, second) => first.order - second.order
);

const premiumCategories = categories.filter((category) => category.isPremium);

function getRotationDayIndex(timestamp: number) {
  return Math.floor((timestamp + ROTATION_UTC_OFFSET_MS) / DAY_MS);
}

/** Premium category unlocked for everyone today, as a showcase of the paid decks. */
export function getFreeTodayCategoryId(timestamp = Date.now()) {
  if (premiumCategories.length === 0) {
    return null;
  }

  const index = getRotationDayIndex(timestamp) % premiumCategories.length;

  return premiumCategories[index]?.id ?? null;
}

export function isCategoryFreeToday(category: Category, timestamp = Date.now()) {
  return category.isPremium && getFreeTodayCategoryId(timestamp) === category.id;
}

/** Every non-premium deck is free; premium decks need an unlock unless free today. */
export function categoryRequiresUnlock(category: Category, timestamp = Date.now()) {
  return category.isPremium && !isCategoryFreeToday(category, timestamp);
}
