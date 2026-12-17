import { categories, getFreeTodayCategoryId } from '../lib/category-access';
import { getCategoryItems, type CategoryItem } from '../lib/category-items';
import {
  buildDeckTiles,
  formatTimeLeft,
  getDeckOfDay,
  getMixCategoryIds,
  msUntilNextRotation,
  pickMixSampleCards,
  pickSampleCards,
  type UnlockState,
} from '../lib/deck-catalog';

const NOON_UTC = Date.UTC(2026, 11, 18, 15, 0); // 12:00 in Brasília

const freeFor = (state: UnlockState) => (_id: string, requiresUnlock: boolean) =>
  requiresUnlock ? state : ('free' as UnlockState);

function orderOf(id: string) {
  return categories.find((category) => category.id === id)!.order;
}

function makeItems(count: number): CategoryItem[] {
  return Array.from({ length: count }, (_, index) => {
    const id = String.fromCharCode(97 + index);
    return { id, categoryId: 'food', nameKey: id, descriptionKey: id, order: index };
  });
}

describe('catálogo de decks', () => {
  test('todo deck do catálogo tem emoji', () => {
    expect(categories.every((c) => typeof c.emoji === 'string' && c.emoji.length > 0)).toBe(true);
  });

  test('grátis destravado, pago bloqueado, deck do dia marcado', () => {
    const tiles = buildDeckTiles(NOON_UTC, freeFor('locked'), {});
    const today = getFreeTodayCategoryId(NOON_UTC);

    expect(tiles).toHaveLength(18);
    expect(tiles.filter((t) => t.isDeckOfDay).map((t) => t.category.id)).toEqual([today]);
    expect(tiles.find((t) => t.category.id === 'movies_tv')!.isLocked).toBe(false);
    expect(tiles.filter((t) => t.isLocked)).toHaveLength(8);
  });

  test('deck liberado por anúncio mostra rodadas restantes', () => {
    const unlock = (id: string, requiresUnlock: boolean): UnlockState =>
      !requiresUnlock ? 'free' : id === 'fantasy_creatures' ? 'ad_session' : 'locked';
    const tile = buildDeckTiles(NOON_UTC, unlock, {
      fantasy_creatures: { roundsRemaining: 3 },
    }).find((t) => t.category.id === 'fantasy_creatures')!;

    expect(tile).toMatchObject({ isLocked: false, adRoundsLeft: 3 });
  });

  test('rodadas de anúncio esgotadas voltam a bloquear', () => {
    const tile = buildDeckTiles(NOON_UTC, freeFor('locked'), {}).find(
      (t) => t.category.id === 'fantasy_creatures'
    )!;

    expect(tile).toMatchObject({ isLocked: true, adRoundsLeft: null });
  });

  test('premium: nada bloqueado e Misturar tudo leva os 18', () => {
    const tiles = buildDeckTiles(NOON_UTC, freeFor('lifetime'), {});

    expect(tiles.some((t) => t.isLocked)).toBe(false);
    expect(getMixCategoryIds(tiles)).toHaveLength(18);
  });

  test('Misturar tudo de quem é grátis: 9 grátis + deck do dia, na ordem', () => {
    const ids = getMixCategoryIds(buildDeckTiles(NOON_UTC, freeFor('locked'), {}));

    expect(ids).toHaveLength(10);
    expect(ids).toEqual([...ids].sort((a, b) => orderOf(a) - orderOf(b)));
  });

  test('Misturar tudo não gasta as rodadas de um deck liberado por anúncio', () => {
    const unlock = (id: string, requiresUnlock: boolean): UnlockState =>
      !requiresUnlock ? 'free' : id === 'fantasy_creatures' ? 'ad_session' : 'locked';
    const tiles = buildDeckTiles(NOON_UTC, unlock, { fantasy_creatures: { roundsRemaining: 3 } });

    expect(getMixCategoryIds(tiles)).not.toContain('fantasy_creatures');
    expect(getMixCategoryIds(tiles)).toHaveLength(10);
  });

  test('deck do dia vira às 03:00 UTC', () => {
    const before = Date.UTC(2026, 11, 18, 2, 59);
    const after = Date.UTC(2026, 11, 18, 3, 0);

    expect(getDeckOfDay(buildDeckTiles(before, freeFor('locked'), {}))!.category.id).toBe(
      getFreeTodayCategoryId(before)
    );
    expect(getDeckOfDay(buildDeckTiles(after, freeFor('locked'), {}))!.category.id).toBe(
      getFreeTodayCategoryId(after)
    );
    expect(getFreeTodayCategoryId(before)).not.toBe(getFreeTodayCategoryId(after));
    expect(msUntilNextRotation(before)).toBe(60_000);
    expect(msUntilNextRotation(after)).toBe(24 * 3_600_000);
  });

  test.each([
    [59_000, '1min'],
    [61 * 60_000, '2h'],
    [6 * 3_600_000, '6h'],
    [30 * 60_000, '30min'],
  ])('formatTimeLeft(%i) → %s', (ms, text) => {
    expect(formatTimeLeft(ms)).toBe(text);
  });

  test('cartas de exemplo: não vistas primeiro, sem repetir', () => {
    const sample = pickSampleCards(makeItems(5), new Set(['a', 'b', 'c']), 3, () => 0.5);

    expect(new Set(sample.map((i) => i.id)).size).toBe(3);
    expect(sample.slice(0, 2).map((i) => i.id).sort()).toEqual(['d', 'e']);
  });

  test('cartas de exemplo com deck menor que 3', () => {
    expect(pickSampleCards(makeItems(2), new Set(), 3)).toHaveLength(2);
  });

  test('Misturar: 3 cartas de 3 decks diferentes', () => {
    const tiles = buildDeckTiles(NOON_UTC, freeFor('locked'), {});
    const cards = pickMixSampleCards(tiles, (id) => getCategoryItems([id]), () => new Set());

    expect(cards).toHaveLength(3);
    expect(new Set(cards.map((c) => c.categoryId)).size).toBe(3);
  });
});
