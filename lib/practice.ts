import { getCategoryItems, type CategoryItem } from '@/lib/category-items';

/** Easy, universally known cards for the first-run practice, in the order they show. */
export const PRACTICE_ITEM_IDS = ['animals_1', 'food_1', 'animals_4'] as const;

const PRACTICE_CATEGORY_IDS = ['animals', 'food'];

export function getPracticeItems(): CategoryItem[] {
  const byId = new Map(getCategoryItems(PRACTICE_CATEGORY_IDS).map((item) => [item.id, item]));

  return PRACTICE_ITEM_IDS.flatMap((id) => {
    const item = byId.get(id);
    return item ? [item] : [];
  });
}
