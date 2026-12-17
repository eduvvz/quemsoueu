import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

import type { CategoryItem } from '@/lib/category-items';

const STORAGE_FILE_NAME = 'card-history.json';

// Item ids already shown, per category, for the current pass through that deck.
type CardHistory = Record<string, string[]>;

let cachedHistory: CardHistory | null = null;

function getStorageFile() {
  if (Platform.OS === 'web') {
    return null;
  }

  return new File(Paths.document, STORAGE_FILE_NAME);
}

function loadHistory(): CardHistory {
  if (cachedHistory) {
    return cachedHistory;
  }

  cachedHistory = {};

  try {
    const file = getStorageFile();

    if (file?.exists) {
      const parsed: unknown = JSON.parse(file.textSync());

      if (typeof parsed === 'object' && parsed !== null) {
        Object.entries(parsed).forEach(([categoryId, ids]) => {
          if (Array.isArray(ids)) {
            cachedHistory![categoryId] = ids.filter(
              (id): id is string => typeof id === 'string'
            );
          }
        });
      }
    }
  } catch (error) {
    console.warn('[card-history] failed to load', error);
  }

  return cachedHistory;
}

function saveHistory(history: CardHistory) {
  try {
    getStorageFile()?.write(JSON.stringify(history));
  } catch (error) {
    console.warn('[card-history] failed to save', error);
  }
}

function shuffle<T>(items: T[]) {
  const shuffled = [...items];

  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }

  return shuffled;
}

/**
 * Builds the deck for a round: cards not seen yet come first (shuffled), cards already
 * seen go last. When every card of a category has been seen, that category starts a
 * new pass, so no card repeats before the whole deck was played, even across launches.
 */
export function buildDeck(items: CategoryItem[]) {
  const history = loadHistory();
  const itemsByCategory = new Map<string, CategoryItem[]>();

  items.forEach((item) => {
    const categoryItems = itemsByCategory.get(item.categoryId) ?? [];
    categoryItems.push(item);
    itemsByCategory.set(item.categoryId, categoryItems);
  });

  let didResetHistory = false;
  const unseen: CategoryItem[] = [];
  const seen: CategoryItem[] = [];

  itemsByCategory.forEach((categoryItems, categoryId) => {
    const seenIds = new Set(history[categoryId] ?? []);
    const categoryUnseen = categoryItems.filter((item) => !seenIds.has(item.id));

    if (categoryUnseen.length === 0) {
      history[categoryId] = [];
      didResetHistory = true;
      unseen.push(...categoryItems);
      return;
    }

    unseen.push(...categoryUnseen);
    seen.push(...categoryItems.filter((item) => seenIds.has(item.id)));
  });

  if (didResetHistory) {
    saveHistory(history);
  }

  return [...shuffle(unseen), ...shuffle(seen)];
}

/** Card ids of this category already shown in the current pass through the deck. */
export function getSeenCardIds(categoryId: string) {
  return new Set(loadHistory()[categoryId] ?? []);
}

export function markCardSeen(item: CategoryItem) {
  const history = loadHistory();
  const seenIds = history[item.categoryId] ?? [];

  if (seenIds.includes(item.id)) {
    return;
  }

  history[item.categoryId] = [...seenIds, item.id];
  saveHistory(history);
}
