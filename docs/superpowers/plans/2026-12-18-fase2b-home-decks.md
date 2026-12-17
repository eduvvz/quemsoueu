# Fase 2B — Home com decks Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace Home + Categorias with one deck screen (deck do dia, grade com emoji, "Misturar tudo") and a deck preview sheet that offers play, rewarded ad or paywall.

**Architecture:** Pure logic in `lib/deck-catalog.ts` and `lib/round-mode.ts` (unit-tested). The preview is `components/DeckPreviewSheet.tsx`: a testable `DeckPreviewContent` plus a thin `@gorhom/bottom-sheet` wrapper. `app/index.tsx` is rewritten to compose them and wire monetization; `app/categories.tsx` is deleted.

**Tech Stack:** Expo SDK 54, React Native 0.81, expo-router 6, TypeScript strict, jest-expo + react-test-renderer 19.1, i18n-js, `@gorhom/bottom-sheet` 5 (already installed), theme from `lib/theme.ts`, `GameText`/`GameButton` from `components/ui/`.

**Spec:** `docs/superpowers/specs/2026-12-18-fase2b-home-decks-design.md`

## Global Constraints

- No new dependencies.
- No literal colors (`#…`, `rgb(`, `rgba(`) and no `fontWeight: '900'` in `app/index.tsx`, `components/DeckPreviewSheet.tsx`: everything from `theme`.
- Every user-visible string goes through `t()` and exists in `locales/ui/{pt,en,es}.json`; counts use `{one, other}` plurals.
- Monetization rules unchanged: 5 rounds per ad (`monetizationConfig.free.sessionRoundsPerAd`), 3 min cooldown, interruption rules.
- Deck of the day rotation stays `getFreeTodayCategoryId` (midnight UTC-3).
- Round modes: `quick` 60 s, `normal` 90 s, `party` 120 s; default `normal`; cycle quick → normal → party → quick.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Check `git branch --show-current` is `feat/ux-fase2b` before each commit.
- Full gate per task: `npm test`, `npx tsc --noEmit`, `npm run lint`.

## Review Focus

1. Home left open across midnight Brasília: the deck-of-day card must switch to the new deck within a minute (Task 1 test on `getDeckOfDay` at 02:59/03:00 UTC; Home ticks every minute in Task 5).
2. Premium (pass or lifetime) player: no lock anywhere, "Misturar tudo" plays all 16 decks, deck-of-day card hides "grátis hoje" and the time left (Task 1 test).
3. Ad-unlocked deck whose rounds ran out (`roundsRemaining` 0 / absent) must show locked again, not "liberado por 0 rodadas" (Task 1 test).
4. Double tap on "Jogar" / ad button must not start two rounds or two ads (Task 4 `isBusy` test; Home sets it in Task 5).
5. Deck with fewer than 3 unseen cards: the preview still shows 3 distinct cards, unseen first (Task 1 test).

---

### Task 1: Deck catalog (pure logic + emoji)

**Files:**
- Modify: `assets/categories/categories.json` (add `"emoji"` to each entry)
- Modify: `lib/card-history.ts` (add `getSeenCardIds`)
- Create: `lib/deck-catalog.ts`
- Test: `__tests__/deck-catalog.test.ts`

**Interfaces:**
- Consumes: `categories`, `Category`, `getFreeTodayCategoryId`, `categoryRequiresUnlock` from `lib/category-access.ts`; `CategoryItem` from `lib/category-items.ts`.
- Produces:
  - `type UnlockState = 'free' | 'ad_session' | 'pass_24h' | 'lifetime' | 'locked'` (exported here; `lib/monetization.tsx` keeps its own identical type).
  - `type DeckTile = { category: Category; emoji: string; isDeckOfDay: boolean; isLocked: boolean; adRoundsLeft: number | null }`
  - `MIX_EMOJI = '🎲'`
  - `buildDeckTiles(now: number, getUnlockState: (id: string, requiresUnlock: boolean) => UnlockState, adSessionUnlocks: Record<string, { roundsRemaining: number }>): DeckTile[]` — in `order`; `adRoundsLeft` only when state is `ad_session`.
  - `getDeckOfDay(tiles: DeckTile[]): DeckTile | null`
  - `getMixCategoryIds(tiles: DeckTile[]): string[]` — every `!isLocked`, in order.
  - `pickSampleCards(items: CategoryItem[], seenIds: Set<string>, count: number, random?: () => number): CategoryItem[]` — unseen first (shuffled), then seen; distinct; `min(count, items.length)`.
  - `pickMixSampleCards(tiles: DeckTile[], itemsFor: (id: string) => CategoryItem[], seenFor: (id: string) => Set<string>, random?: () => number): CategoryItem[]` — shuffle unlocked decks, take first 3, 1 card each via `pickSampleCards`.
  - `msUntilNextRotation(now: number): number`
  - `formatTimeLeft(ms: number): string` — `≥ 1 h` → `${ceil(h)}h`, else `${max(1, ceil(min))}min`.
  - In `lib/card-history.ts`: `getSeenCardIds(categoryId: string): Set<string>`.

Emoji values (spec §3): movies_tv 🎬, superheroes_villains 🦸, video_game_characters 🎮, celebrities ⭐, athletes 🏆, musicians 🎤, cartoons_animation 📺, fantasy_creatures 🐉, animals 🐶, food 🍕, professions 💼, everyday_objects 🔑, famous_brands 🛍️, countries 🌎, party_mode 🎉, brazilian_personalities 🇧🇷.

- [ ] **Step 1: Write the failing tests** in `__tests__/deck-catalog.test.ts`:

```ts
const NOON_UTC = Date.UTC(2026, 11, 18, 15, 0); // 12:00 in Brasília
const freeFor = (state: UnlockState) => (_id: string, requiresUnlock: boolean) =>
  requiresUnlock ? state : 'free';

test('todo deck do catálogo tem emoji', () => {
  expect(categories.every((c) => typeof c.emoji === 'string' && c.emoji.length > 0)).toBe(true);
});
test('grátis destravado, pago bloqueado, deck do dia marcado', () => {
  const tiles = buildDeckTiles(NOON_UTC, freeFor('locked'), {});
  const today = getFreeTodayCategoryId(NOON_UTC);
  expect(tiles).toHaveLength(16);
  expect(tiles.filter((t) => t.isDeckOfDay).map((t) => t.category.id)).toEqual([today]);
  expect(tiles.find((t) => t.category.id === 'movies_tv')!.isLocked).toBe(false);
  expect(tiles.filter((t) => t.isLocked)).toHaveLength(7); // 8 pagos − deck do dia
});
test('deck liberado por anúncio mostra rodadas restantes', () => {
  const unlock = (id: string, r: boolean) => (!r ? 'free' : id === 'fantasy_creatures' ? 'ad_session' : 'locked');
  const tile = buildDeckTiles(NOON_UTC, unlock, { fantasy_creatures: { roundsRemaining: 3 } })
    .find((t) => t.category.id === 'fantasy_creatures')!;
  expect(tile).toMatchObject({ isLocked: false, adRoundsLeft: 3 });
});
test('rodadas de anúncio esgotadas voltam a bloquear', () => {
  const tile = buildDeckTiles(NOON_UTC, freeFor('locked'), {}).find((t) => t.category.id === 'fantasy_creatures')!;
  expect(tile).toMatchObject({ isLocked: true, adRoundsLeft: null });
});
test('premium: nada bloqueado e Misturar tudo leva os 16', () => {
  const tiles = buildDeckTiles(NOON_UTC, freeFor('lifetime'), {});
  expect(tiles.some((t) => t.isLocked)).toBe(false);
  expect(getMixCategoryIds(tiles)).toHaveLength(16);
});
test('Misturar tudo de quem é grátis: 8 grátis + deck do dia, na ordem', () => {
  const ids = getMixCategoryIds(buildDeckTiles(NOON_UTC, freeFor('locked'), {}));
  expect(ids).toHaveLength(9);
  expect(ids).toEqual([...ids].sort((a, b) => orderOf(a) - orderOf(b)));
});
test('deck do dia vira às 03:00 UTC', () => {
  const before = Date.UTC(2026, 11, 18, 2, 59);
  const after = Date.UTC(2026, 11, 18, 3, 0);
  expect(getDeckOfDay(buildDeckTiles(before, freeFor('locked'), {}))!.category.id).toBe(getFreeTodayCategoryId(before));
  expect(getDeckOfDay(buildDeckTiles(after, freeFor('locked'), {}))!.category.id).toBe(getFreeTodayCategoryId(after));
  expect(msUntilNextRotation(before)).toBe(60_000);
  expect(msUntilNextRotation(after)).toBe(24 * 3_600_000);
});
test.each([[59_000, '1min'], [61 * 60_000, '2h'], [6 * 3_600_000, '6h'], [30 * 60_000, '30min']])(
  'formatTimeLeft(%i) → %s', (ms, text) => expect(formatTimeLeft(ms)).toBe(text));
test('cartas de exemplo: não vistas primeiro, sem repetir', () => {
  const items = makeItems(5); // ids a..e
  const sample = pickSampleCards(items, new Set(['a', 'b', 'c']), 3, () => 0.5);
  expect(new Set(sample.map((i) => i.id)).size).toBe(3);
  expect(sample.slice(0, 2).map((i) => i.id).sort()).toEqual(['d', 'e']);
});
test('cartas de exemplo com deck menor que 3', () => {
  expect(pickSampleCards(makeItems(2), new Set(), 3)).toHaveLength(2);
});
test('Misturar: 3 cartas de 3 decks diferentes', () => {
  const tiles = buildDeckTiles(NOON_UTC, freeFor('locked'), {});
  const cards = pickMixSampleCards(tiles, (id) => getCategoryItems([id]), () => new Set());
  expect(new Set(cards.map((c) => c.categoryId)).size).toBe(3);
});
```

(`orderOf` and `makeItems` are local helpers in the test file.)

- [ ] **Step 2: Run** `npx jest __tests__/deck-catalog.test.ts` — Expected: FAIL (module `lib/deck-catalog` not found).
- [ ] **Step 3: Implement** the emoji field, `getSeenCardIds`, and `lib/deck-catalog.ts` per Interfaces. `msUntilNextRotation`: next multiple of `DAY_MS` after `now + ROTATION_UTC_OFFSET_MS` (export `ROTATION_UTC_OFFSET_MS` and `DAY_MS` from `lib/category-access.ts` rather than duplicating).
- [ ] **Step 4: Run** `npx jest __tests__/deck-catalog.test.ts` — Expected: PASS. Then the full gate.
- [ ] **Step 5: Commit** `feat(decks): catálogo de decks com emoji, deck do dia e cartas de exemplo`.

### Task 2: Round mode preference

**Files:**
- Create: `lib/round-mode.ts`
- Modify: `app/game.tsx:55-59` (`TIME_MODES` → import), `app/game.tsx:91,144-146` (`RoundSource`)
- Test: `__tests__/round-mode.test.ts`

**Interfaces:**
- Produces: `type RoundMode = 'quick' | 'normal' | 'party'`; `ROUND_MODE_SECONDS: Record<RoundMode, number>` = `{ quick: 60, normal: 90, party: 120 }`; `isRoundMode(value: unknown): value is RoundMode`; `nextRoundMode(mode: RoundMode): RoundMode`; `loadRoundMode(): RoundMode` (sync, cached, file `preferences.json` key `roundMode`, default `'normal'`, failures only `console.warn`); `saveRoundMode(mode: RoundMode): void`.
  - `type StartSource = 'deck_of_day' | 'deck_preview' | 'mix'`; `buildGameRoute(categoryIds: string[], mode: RoundMode, source: StartSource)` → `{ pathname: '/game', params: { categories: categoryIds.join(','), autostart: mode, source } }`.
- In `game.tsx`: `type RoundSource = 'deck_of_day' | 'deck_preview' | 'mix' | 'restart'`; `toRoundSource` returns the value when it is `deck_of_day`/`mix`, else `'deck_preview'`. Replace `TIME_MODES`/`isTimeMode` with `ROUND_MODE_SECONDS`/`isRoundMode`.

- [ ] **Step 1: Write failing tests**: `buildGameRoute(['food', 'animals'], 'party', 'mix')` equals `{ pathname: '/game', params: { categories: 'food,animals', autostart: 'party', source: 'mix' } }`; `nextRoundMode` cycle (`quick→normal`, `normal→party`, `party→quick`); `ROUND_MODE_SECONDS` equals `{quick:60, normal:90, party:120}`; `isRoundMode('party')` true, `isRoundMode('fast')` false; with `expo-file-system` mocked (`jest.mock('expo-file-system', …)` returning a `File` whose `exists` is false) `loadRoundMode()` returns `'normal'`; with the file returning `{"roundMode":"turbo"}` it returns `'normal'`; after `saveRoundMode('party')`, `loadRoundMode()` returns `'party'` (use `jest.isolateModules` per case to reset the cache).
- [ ] **Step 2: Run** `npx jest __tests__/round-mode.test.ts` — Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `lib/round-mode.ts` (same storage pattern as `lib/onboarding.ts`) and the `game.tsx` changes.
- [ ] **Step 4: Run** the test, then the full gate — Expected: PASS, tsc clean.
- [ ] **Step 5: Commit** `feat(game): duração da rodada salva e novas origens de rodada`.

### Task 3: Texts (pt, en, es)

**Files:**
- Modify: `locales/ui/pt.json`, `locales/ui/en.json`, `locales/ui/es.json`
- Test: `__tests__/i18n-fase2b.test.ts`

**Interfaces:**
- Produces keys (pt copy from spec §6; en/es are translations with the same placeholders):
  - `app.home.pace` "⏱ %{seconds} s"; `app.home.paceA11y` "Duração da rodada: %{seconds} segundos. Toque para mudar."; `app.home.deckOfDay` "Deck do dia"; `app.home.deckOfDayFree` "Deck do dia · grátis hoje"; `app.home.deckOfDayLeft` "Grátis por mais %{time}"; `app.home.todayBadge` "Hoje"; `app.home.play` "Jogar"; `app.home.allDecks` "Todos os decks"; `app.home.mixName` "Misturar tudo"; `app.home.mixDescription` "Cartas de todos os decks liberados para você."; `app.home.lockedA11y` "%{name}, bloqueado".
  - `app.preview.moreCards` {one "+ 1 carta", other "+ %{count} cartas"}; `app.preview.play` "Jogar · %{seconds} s"; `app.preview.watchAd` "Ver 1 anúncio e jogar %{rounds} rodadas"; `app.preview.adLoading` "Carregando anúncio…"; `app.preview.adCooldown` "Próximo anúncio em %{time}"; `app.preview.unlockAll` "Liberar todos os decks"; `app.preview.adRoundsLeft` {one "Liberado por mais 1 rodada", other "Liberado por mais %{count} rodadas"}; `app.preview.close` "Fechar".
- Old keys are removed in Task 6, not here (the old screens still use them).

- [ ] **Step 1: Write failing tests**: for each locale and each key above, `i18n.t(key, { locale, seconds: 90, time: '6h', name: 'X', rounds: 5, count: 2 })` does not start with `[missing`; and these exact pt values: `app.preview.moreCards` count 1 → `'+ 1 carta'`, count 47 → `'+ 47 cartas'`; `app.preview.adRoundsLeft` count 1 → `'Liberado por mais 1 rodada'`; `app.home.pace` seconds 90 → `'⏱ 90 s'`.
- [ ] **Step 2: Run** `npx jest __tests__/i18n-fase2b.test.ts` — Expected: FAIL (missing translations).
- [ ] **Step 3: Add** the keys to the three JSON files.
- [ ] **Step 4: Run** the test, then the full gate — Expected: PASS.
- [ ] **Step 5: Commit** `feat(i18n): textos da Home de decks e da prévia`.

### Task 4: Deck preview sheet

**Files:**
- Create: `components/DeckPreviewSheet.tsx`
- Modify: `__tests__/theme.test.ts` (add the file to `SCREEN_FILES_WITHOUT_LOOSE_COLORS`)
- Test: `__tests__/deck-preview.test.tsx`

**Interfaces:**
- Consumes: `DeckTile`, `MIX_EMOJI` (Task 1); keys from Task 3; `GameText`, `GameButton`, `theme`.
- Produces:
  - `type PreviewDeck = { kind: 'deck'; tile: DeckTile } | { kind: 'mix' }`
  - `type DeckPreviewContentProps = { deck: PreviewDeck; sampleCards: CategoryItem[]; totalCards: number; roundSeconds: number; isBusy: boolean; isAdLoading: boolean; adError: string | null; adCooldownRemainingMs: number; canWatchAd: boolean; onPlay: () => void; onWatchAdAndPlay: () => void; onUnlockAll: () => void }`
  - `export function DeckPreviewContent(props)` — pure view (spec §2 layout). Card names via `t(item.nameKey)`. "+ N" with N = `totalCards - sampleCards.length`, hidden when ≤ 0. Cooldown time `m:ss`. Ad button label: loading → `adLoading`; `!canWatchAd && adCooldownRemainingMs > 0` → `adCooldown`; else `watchAd` with `rounds: monetizationConfig.free.sessionRoundsPerAd`. Ad button disabled when `isBusy || isAdLoading || !canWatchAd`; play disabled when `isBusy`. `adError` rendered with `tone` default and `style={{ color: theme.colors.pass }}`. Mix uses `MIX_EMOJI`, `app.home.mixName`, `app.home.mixDescription`.
  - `export function DeckPreviewSheet(props: Omit<DeckPreviewContentProps, 'deck'> & { deck: PreviewDeck | null; onClose: () => void })` — `BottomSheetModal` with `enableDynamicSizing`, backdrop/handle/background styled like `PremiumOfferModal`; presents when `deck` becomes non-null, dismisses when null; `onDismiss` → `onClose`.

- [ ] **Step 1: Write failing tests** rendering `DeckPreviewContent` with `react-test-renderer` (find buttons by `accessibilityRole === 'button'`, like `__tests__/game-button.test.tsx`):
  - unlocked tile → one button labelled `'Jogar · 90 s'`; pressing calls `onPlay`; text `'+ 47 cartas'` with `totalCards` 50 and 3 cards.
  - unlocked ad tile with `adRoundsLeft: 3` → text `'Liberado por mais 3 rodadas'`.
  - locked tile, `canWatchAd` true → buttons `'Ver 1 anúncio e jogar 5 rodadas'` and `'Liberar todos os decks'`; pressing each calls its handler.
  - locked tile, `canWatchAd` false, `adCooldownRemainingMs` 133_000 → ad button label `'Próximo anúncio em 2:13'` and `accessibilityState.disabled` true.
  - `isBusy` true → play button disabled and `onPlay` not called when pressed.
  - `adError: 'falhou'` → text `'falhou'` rendered.
  - mix → title `'Misturar tudo'`, no lock text, play button present.
- [ ] **Step 2: Run** `npx jest __tests__/deck-preview.test.tsx` — Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `components/DeckPreviewSheet.tsx`; add it to the theme guard list.
- [ ] **Step 4: Run** the test, then the full gate — Expected: PASS (theme guard included).
- [ ] **Step 5: Commit** `feat(decks): prévia do deck com jogar, anúncio e liberar todos`.

### Task 5: New Home

**Files:**
- Modify (rewrite): `app/index.tsx`
- Modify: `__tests__/theme.test.ts` (add `app/index.tsx` to the guard list)

**Interfaces:**
- Consumes: Tasks 1–4 (`buildGameRoute`, `loadRoundMode`, `saveRoundMode`, `nextRoundMode`, `ROUND_MODE_SECONDS` from Task 2); `useMonetization()` (`getCategoryUnlockState`, `adSessionUnlocks`, `canWatchRewardedAd`, `adCooldownRemainingMs`, `watchAdToUnlockSession`, `unlock24hPass`, `trackMonetizationEvent`, `isPremiumUser`, `hasActivePass`, `lifetimeUnlocked`, `passExpiresAt`, `roundsPlayed`); `useRevenueCat()`; `showRewardedAdForPremiumSession`, `gatherAdsConsent`, `isAdsPrivacyOptionsRequired`, `showAdsPrivacyOptionsForm` from `lib/admob`; `getCategoryItems`; `getSeenCardIds`, `markCardSeen`; `PremiumOfferModal`.

Behavior (spec §1, §2, §7) — decisions the implementer needs:
- State: `roundMode` (init `loadRoundMode()`), `preview: PreviewDeck | null`, `sampleCards` (picked once when `preview` is set, then each card `markCardSeen`), `paywall: { category: Category | null; trigger: 'home' | 'locked_category' } | null`, `reopenAfterPurchase: string | null`, `isBusy`, `isAdLoading`, `adError`, minute tick (`setInterval` 60 s) that recomputes tiles, deck of day and time left.
- Tiles: `buildDeckTiles(Date.now(), getCategoryUnlockState, adSessionUnlocks)` each render. When `preview` is a deck, re-resolve its tile by id from the fresh tiles so the sheet reflects new state without closing.
- Start round: guard with `isBusy`; capture `game_started` `{ category_ids, category_count, source, round_seconds }`; `router.push(buildGameRoute(ids, roundMode, source))`; close preview; reset `isBusy` on focus (`useFocusEffect`).
- Deck-of-day "Jogar": source `deck_of_day`. Preview play: `deck_preview`, or `mix` with `getMixCategoryIds(tiles)`.
- Ad: capture `deck_ad_tapped` `{ category_id, can_watch_ad }`; then the same sequence as `handleWatchAdToUnlockSession` in the deleted `app/categories.tsx` (load errors → `t('app.premium.adLoadFailed')`); on success start the round with `[id]`, source `deck_preview`.
- Unlock all: close preview, `setPaywall({ category, trigger: 'locked_category' })`, `trackMonetizationEvent('paywall_viewed', { trigger, category_id })`; pass `categoryName`, and `onWatchAdToUnlockSession` runs the ad flow for that category. On successful purchase: close paywall, reopen preview of `reopenAfterPurchase`.
- Premium pill: paywall with `category: null`, trigger `home`; its free link just closes.
- `deck_preview_opened` `{ category_id: id | 'mix', is_locked, is_deck_of_day, rounds_played }` when a preview opens; `pace_changed` `{ round_seconds }` on chip tap (then `saveRoundMode`).
- `from=round_end` param → capture `new_match_opened` once on mount.
- Layout and tokens exactly as spec §1 (3 columns; deck card `surface`, radius `md`; locked emoji opacity 0.5 with 🔒; mix card `surfaceRaised` with dashed `accent` border; deck-of-day card `accent` with 4 pt hard shadow `accentShadow`). Names in grid: `numberOfLines={2}` + `adjustsFontSizeToFit`.

- [ ] **Step 1: Add `app/index.tsx` to the theme guard list and run** `npx jest __tests__/theme.test.ts` — Expected: FAIL (old Home has literal colors and weight 900).
- [ ] **Step 2: Rewrite** `app/index.tsx`.
- [ ] **Step 3: Run** the full gate — Expected: PASS.
- [ ] **Step 4: Commit** `feat(home): Home de decks com deck do dia, grade e prévia`.

### Task 6: Remove Categorias and old texts

**Files:**
- Delete: `app/categories.tsx`
- Modify: `app/_layout.tsx:171-177` (remove the `categories` `Stack.Screen`), `app/game.tsx:1164-1171` (`performNewMatch`), `locales/ui/{pt,en,es}.json`
- Test: `__tests__/i18n-fase2b.test.ts` (extend)

**Interfaces:**
- `performNewMatch`: `router.dismissAll(); router.replace({ pathname: '/', params: { from: 'round_end' } });`
- Remove keys: `app.categories` (whole object), `app.navigation.categories`, and in `app.home`: `badge`, `title`, `subtitle`, `previewWord`, `start`, `startHint`, `categories`. Before removing each, `grep -rn` the key in `app components lib` and keep any key still referenced (record a ruling if so).

- [ ] **Step 1: Extend the i18n test**: for each locale, `app.categories` and `app.home.startHint` resolve to `[missing …]` (i.e. `i18n.t('app.home.startHint', { locale }).startsWith('[missing')`); and `grep`-style assertion that no file under `app/` references `'/categories'` (read `app/game.tsx`, `app/index.tsx`, `app/_layout.tsx` and assert `not.toMatch(/['"]\/categories['"]|name="categories"/)`).
- [ ] **Step 2: Run** `npx jest __tests__/i18n-fase2b.test.ts` — Expected: FAIL.
- [ ] **Step 3: Delete, edit and prune** as listed.
- [ ] **Step 4: Run** the full gate — Expected: PASS.
- [ ] **Step 5: Commit** `refactor: remove a tela de Categorias e textos antigos`.

### Task 7: Simulator check

**Files:** none committed (temporary capture edits are reverted).

- [ ] **Step 1:** Start Metro on 8082 and open the app on the iPhone 16 Pro simulator (pt-BR). Capture: Home top (deck do dia + chip), grid with locks, preview of a free deck, preview of a locked deck, paywall opened from "Liberar todos".
- [ ] **Step 2:** Tap the chip three times: label goes 90 → 120 → 60 → 90; relaunch keeps the last value.
- [ ] **Step 3:** "Jogar" on the deck of the day starts a round (forced landscape with the `TEMP-UX-CAPTURE` edit and a short `normal`, reverted with `git checkout -- app/game.tsx`); "Trocar deck" on the result returns to the Home.
- [ ] **Step 4:** Any defect found: fix with a failing test first where the logic is testable, commit `fix(home): …`, rerun the gate.
