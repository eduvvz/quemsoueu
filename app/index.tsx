import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DeckPreviewSheet, type PreviewDeck } from '@/components/DeckPreviewSheet';
import { PremiumOfferModal } from '@/components/PremiumOfferModal';
import { GameButton } from '@/components/ui/GameButton';
import { GameText } from '@/components/ui/GameText';
import {
  gatherAdsConsent,
  isAdsPrivacyOptionsRequired,
  showAdsPrivacyOptionsForm,
  showRewardedAdForPremiumSession,
} from '@/lib/admob';
import type { Category } from '@/lib/category-access';
import { getCategoryItems, type CategoryItem } from '@/lib/category-items';
import { getSeenCardIds, markCardSeen } from '@/lib/card-history';
import {
  buildDeckTiles,
  formatTimeLeft,
  getDeckOfDay,
  getMixCategoryIds,
  MIX_EMOJI,
  msUntilNextRotation,
  pickMixSampleCards,
  pickSampleCards,
  type DeckTile,
} from '@/lib/deck-catalog';
import { t } from '@/lib/i18n';
import { monetizationConfig, useMonetization } from '@/lib/monetization';
import { getPostHogClient } from '@/lib/posthog';
import { useRevenueCat, type PurchaseTrigger } from '@/lib/revenuecat';
import {
  buildGameRoute,
  loadRoundMode,
  nextRoundMode,
  ROUND_MODE_SECONDS,
  saveRoundMode,
  type StartSource,
} from '@/lib/round-mode';
import { theme } from '@/lib/theme';

const MINUTE_MS = 60 * 1000;
const SAMPLE_CARD_COUNT = 3;
const GRID_COLUMNS = 3;
const MIX_ID = 'mix';

type PreviewId = string | typeof MIX_ID;
type GridItem = { kind: 'mix' } | { kind: 'deck'; tile: DeckTile } | { kind: 'spacer' };
type PaywallState = { category: Category | null; trigger: PurchaseTrigger };

function chunkRows(items: GridItem[]) {
  const rows: GridItem[][] = [];

  for (let index = 0; index < items.length; index += GRID_COLUMNS) {
    const row = items.slice(index, index + GRID_COLUMNS);

    while (row.length < GRID_COLUMNS) {
      row.push({ kind: 'spacer' });
    }

    rows.push(row);
  }

  return rows;
}

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ from?: string }>();
  const [now, setNow] = useState(() => Date.now());
  const [roundMode, setRoundMode] = useState(loadRoundMode);
  const [previewId, setPreviewId] = useState<PreviewId | null>(null);
  const [sampleCards, setSampleCards] = useState<CategoryItem[]>([]);
  const [paywall, setPaywall] = useState<PaywallState | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [isAdLoading, setIsAdLoading] = useState(false);
  const [adError, setAdError] = useState<string | null>(null);
  const [isPrivacyOptionsRequired, setIsPrivacyOptionsRequired] = useState(false);
  // Refs guard against a double tap firing before the disabled state re-renders.
  const isBusyRef = useRef(false);
  const isAdLoadingRef = useRef(false);
  const {
    adCooldownRemainingMs,
    adSessionUnlocks,
    canWatchRewardedAd,
    getCategoryUnlockState,
    hasActivePass,
    isPremiumUser,
    lifetimeUnlocked,
    passExpiresAt,
    roundsPlayed,
    trackMonetizationEvent,
    unlock24hPass,
    watchAdToUnlockSession,
  } = useMonetization();
  const {
    errorMessage: revenueCatError,
    isLoading: isPurchaseLoading,
    lifetimePriceString,
    openCustomerCenter,
    pass24hPriceString,
    purchaseConsumable,
    purchaseLifetime,
    restorePurchases,
  } = useRevenueCat();

  const tiles = buildDeckTiles(now, getCategoryUnlockState, adSessionUnlocks);
  const deckOfDay = getDeckOfDay(tiles);
  // Locked decks are the ones a rewarded ad opens; premium players have none.
  const hasAdDecks = tiles.some((tile) => tile.isLocked);
  const roundSeconds = ROUND_MODE_SECONDS[roundMode];
  const showsPassTimeLeft = hasActivePass && !lifetimeUnlocked && passExpiresAt !== null;

  // Minute clock: deck-of-day countdown, rotation at midnight and the pass time left.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), MINUTE_MS);

    return () => clearInterval(timer);
  }, []);

  // Back from a round (or the ad screen): actions are available again.
  useFocusEffect(
    useCallback(() => {
      isBusyRef.current = false;
      setIsBusy(false);
      setNow(Date.now());
    }, [])
  );

  // Player chose "Trocar deck" after a round: triggers the game feedback survey.
  useEffect(() => {
    if (params.from === 'round_end') {
      getPostHogClient().capture('new_match_opened');
    }
  }, [params.from]);

  // Users in regions with ad consent rules (EEA, UK, Switzerland) must be able to change it.
  useEffect(() => {
    let isCancelled = false;

    void gatherAdsConsent()
      .then(() => isAdsPrivacyOptionsRequired())
      .then((isRequired) => {
        if (!isCancelled) {
          setIsPrivacyOptionsRequired(isRequired);
        }
      });

    return () => {
      isCancelled = true;
    };
  }, []);

  let premiumLabel = t('app.home.removeAds');

  if (showsPassTimeLeft) {
    premiumLabel = t('app.home.passTimeLeft', { time: formatTimeLeft(passExpiresAt - now) });
  } else if (isPremiumUser) {
    premiumLabel = t('app.home.premiumActive');
  }

  // Resolved from the fresh tiles so an open preview follows unlocks and the day rotation.
  let previewDeck: PreviewDeck | null = null;
  let previewTotalCards = 0;

  if (previewId === MIX_ID) {
    previewDeck = { kind: 'mix' };
    previewTotalCards = getCategoryItems(getMixCategoryIds(tiles)).length;
  } else if (previewId) {
    const tile = tiles.find((candidate) => candidate.category.id === previewId);

    if (tile) {
      previewDeck = { kind: 'deck', tile };
      previewTotalCards = getCategoryItems([tile.category.id]).length;
    }
  }

  function openPreview(id: PreviewId) {
    // A second tap while a round starts would land on the grid under the button and open
    // a sheet on top of the game screen (the sheet provider wraps the whole stack).
    if (isBusyRef.current) {
      return;
    }

    const tile = tiles.find((candidate) => candidate.category.id === id);
    const cards =
      id === MIX_ID
        ? pickMixSampleCards(tiles, (categoryId) => getCategoryItems([categoryId]), getSeenCardIds)
        : pickSampleCards(getCategoryItems([id]), getSeenCardIds(id), SAMPLE_CARD_COUNT);

    // The guesser may be the one looking: these cards go to the end of the deck.
    cards.forEach(markCardSeen);
    setSampleCards(cards);
    setAdError(null);
    setPreviewId(id);
    getPostHogClient().capture('deck_preview_opened', {
      category_id: id,
      is_locked: tile?.isLocked ?? false,
      // Locked tiles show the "📺 Ad" badge (was a padlock): compare locked opens before/after.
      has_ad_badge: tile?.isLocked ?? false,
      is_deck_of_day: tile?.isDeckOfDay ?? false,
      rounds_played: roundsPlayed,
    });
  }

  function startRound(categoryIds: string[], source: StartSource) {
    if (isBusyRef.current || categoryIds.length === 0) {
      return;
    }

    isBusyRef.current = true;
    setIsBusy(true);
    setPreviewId(null);
    getPostHogClient().capture('game_started', {
      category_ids: categoryIds,
      category_count: categoryIds.length,
      source,
      round_seconds: roundSeconds,
    });
    router.push(buildGameRoute(categoryIds, roundMode, source));
  }

  function changePace() {
    const next = nextRoundMode(roundMode);

    setRoundMode(next);
    saveRoundMode(next);
    getPostHogClient().capture('pace_changed', { round_seconds: ROUND_MODE_SECONDS[next] });
  }

  async function watchAdAndPlay(categoryId: string) {
    if (isBusyRef.current || isAdLoadingRef.current) {
      return;
    }

    getPostHogClient().capture('deck_ad_tapped', {
      category_id: categoryId,
      can_watch_ad: canWatchRewardedAd(),
    });
    isAdLoadingRef.current = true;
    setIsAdLoading(true);
    setAdError(null);
    const result = await showRewardedAdForPremiumSession();
    isAdLoadingRef.current = false;
    setIsAdLoading(false);

    if (result !== 'rewarded') {
      if (result === 'load_timeout' || result === 'load_failed') {
        setAdError(t('app.premium.adLoadFailed'));
      }
      return;
    }

    if (!watchAdToUnlockSession(categoryId)) {
      return;
    }

    setPaywall(null);
    startRound([categoryId], 'deck_preview');
  }

  function openPaywall(category: Category | null) {
    const trigger: PurchaseTrigger = category ? 'locked_category' : 'home';

    setPreviewId(null);
    setAdError(null);
    setPaywall({ category, trigger });
    trackMonetizationEvent('paywall_viewed', { trigger, category_id: category?.id ?? null });
  }

  function afterPurchase() {
    const category = paywall?.category ?? null;

    setPaywall(null);

    // Bought from a deck's preview: back to that deck, now open, ready to play.
    if (category) {
      openPreview(category.id);
    }
  }

  async function handleUnlock24hPass() {
    const result = await purchaseConsumable(paywall?.trigger ?? 'home');

    if (result.success) {
      unlock24hPass();
      afterPurchase();
    }
  }

  async function handleUnlockLifetime() {
    const result = await purchaseLifetime(paywall?.trigger ?? 'home');

    if (result.success) {
      afterPurchase();
    }
  }

  function renderGridItem(item: GridItem, key: string) {
    if (item.kind === 'spacer') {
      return <View key={key} style={styles.gridCell} />;
    }

    if (item.kind === 'mix') {
      return (
        <Pressable
          key={key}
          accessibilityRole="button"
          accessibilityLabel={t('app.home.mixName')}
          onPress={() => openPreview(MIX_ID)}
          style={({ pressed }) => [styles.gridCell, styles.deckTile, styles.mixTile, pressed && styles.tilePressed]}>
          <GameText style={styles.tileEmoji}>{MIX_EMOJI}</GameText>
          <GameText variant="label" numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.8} style={styles.tileName}>
            {t('app.home.mixName')}
          </GameText>
        </Pressable>
      );
    }

    const { tile } = item;
    const name = t(tile.category.nameKey);

    return (
      <Pressable
        key={key}
        accessibilityRole="button"
        accessibilityLabel={tile.isLocked ? t('app.home.lockedA11y', { name }) : name}
        onPress={() => openPreview(tile.category.id)}
        style={({ pressed }) => [styles.gridCell, styles.deckTile, pressed && styles.tilePressed]}>
        <GameText style={styles.tileEmoji}>{tile.emoji}</GameText>
        <GameText
          variant="label"
          numberOfLines={2}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
          style={styles.tileName}>
          {name}
        </GameText>
        {tile.isLocked ? (
          // Locked decks open with a rewarded ad: say so on the tile, not just a padlock.
          <View style={styles.adBadge}>
            <GameText variant="label" tone="accent" numberOfLines={1}>
              {t('app.home.adBadge')}
            </GameText>
          </View>
        ) : null}
        {tile.isDeckOfDay ? (
          <View style={[styles.tileCorner, styles.todayBadge]}>
            <GameText variant="label" tone="onAccent">
              {t('app.home.todayBadge')}
            </GameText>
          </View>
        ) : null}
      </Pressable>
    );
  }

  const gridRows = chunkRows([
    { kind: 'mix' },
    ...tiles.map((tile): GridItem => ({ kind: 'deck', tile })),
  ]);

  return (
    <View style={styles.container}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + theme.space.lg,
            paddingBottom: Math.max(insets.bottom + theme.space.lg, theme.space.xxl),
          },
        ]}>
        <View style={styles.topBar}>
          <GameText variant="heading">{t('app.home.logo')}</GameText>
          <Pressable
            accessibilityRole="button"
            onPress={() => openPaywall(null)}
            style={({ pressed }) => [styles.pill, pressed && styles.tilePressed]}>
            <GameText variant="label" tone="accent" numberOfLines={1}>
              {`👑 ${premiumLabel}`}
            </GameText>
          </Pressable>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('app.home.paceA11y', { seconds: roundSeconds })}
          onPress={changePace}
          style={({ pressed }) => [styles.pill, styles.paceChip, pressed && styles.tilePressed]}>
          <GameText variant="label" tone="muted">
            {t('app.home.pace', { seconds: roundSeconds })}
          </GameText>
        </Pressable>

        {deckOfDay ? (
          <View style={styles.deckOfDay}>
            <GameText variant="label" tone="onAccent" style={styles.deckOfDayTag}>
              {isPremiumUser ? t('app.home.deckOfDay') : t('app.home.deckOfDayFree')}
            </GameText>
            <View style={styles.deckOfDayName}>
              <GameText style={styles.deckOfDayEmoji}>{deckOfDay.emoji}</GameText>
              <GameText
                variant="title"
                tone="onAccent"
                numberOfLines={2}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
                style={styles.flex}>
                {t(deckOfDay.category.nameKey)}
              </GameText>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${t('app.home.play')}: ${t(deckOfDay.category.nameKey)}`}
              accessibilityState={{ disabled: isBusy }}
              disabled={isBusy}
              onPress={() => startRound([deckOfDay.category.id], 'deck_of_day')}
              style={({ pressed }) => [styles.deckOfDayPlay, pressed && styles.deckOfDayPlayPressed]}>
              <GameText variant="heading" tone="accent">
                {t('app.home.play')}
              </GameText>
            </Pressable>
            {isPremiumUser ? null : (
              <GameText variant="label" tone="onAccent" style={styles.centered}>
                {t('app.home.deckOfDayLeft', { time: formatTimeLeft(msUntilNextRotation(now)) })}
              </GameText>
            )}
          </View>
        ) : null}

        <GameText variant="label" tone="muted" style={styles.sectionLabel}>
          {t('app.home.allDecks')}
        </GameText>
        {hasAdDecks ? (
          <GameText variant="label" tone="accent">
            {t('app.home.adHint', { rounds: monetizationConfig.free.sessionRoundsPerAd })}
          </GameText>
        ) : null}
        <View style={styles.grid}>
          {gridRows.map((row, rowIndex) => (
            <View key={rowIndex} style={styles.gridRow}>
              {row.map((item, columnIndex) => renderGridItem(item, `${rowIndex}-${columnIndex}`))}
            </View>
          ))}
        </View>

        {isPrivacyOptionsRequired ? (
          <GameButton
            variant="link"
            label={t('app.home.privacyOptions')}
            onPress={() => void showAdsPrivacyOptionsForm()}
          />
        ) : null}
      </ScrollView>

      <DeckPreviewSheet
        deck={previewDeck}
        sampleCards={sampleCards}
        totalCards={previewTotalCards}
        roundSeconds={roundSeconds}
        isBusy={isBusy}
        isAdLoading={isAdLoading}
        adError={adError}
        adCooldownRemainingMs={adCooldownRemainingMs}
        canWatchAd={canWatchRewardedAd()}
        onPlay={() =>
          previewId === MIX_ID
            ? startRound(getMixCategoryIds(tiles), 'mix')
            : previewId && startRound([previewId], 'deck_preview')
        }
        onWatchAdAndPlay={() => previewId && previewId !== MIX_ID && void watchAdAndPlay(previewId)}
        onUnlockAll={() => {
          const tile = tiles.find((candidate) => candidate.category.id === previewId);
          openPaywall(tile?.category ?? null);
        }}
        onClose={() => setPreviewId(null)}
      />

      <PremiumOfferModal
        trigger={paywall?.trigger ?? 'home'}
        visible={paywall !== null}
        categoryName={paywall?.category ? t(paywall.category.nameKey) : undefined}
        adCooldownRemainingMs={adCooldownRemainingMs}
        canWatchAd={canWatchRewardedAd()}
        isRewardedAdLoading={isAdLoading}
        rewardedAdError={adError}
        isPurchaseLoading={isPurchaseLoading}
        lifetimePrice={lifetimePriceString ?? undefined}
        pass24hPrice={pass24hPriceString ?? undefined}
        purchaseError={revenueCatError}
        onClose={() => setPaywall(null)}
        onOpenCustomerCenter={openCustomerCenter}
        onRestorePurchases={restorePurchases}
        onWatchAdToUnlockSession={() =>
          paywall?.category ? void watchAdAndPlay(paywall.category.id) : setPaywall(null)
        }
        onUnlock24hPass={handleUnlock24hPass}
        onUnlockLifetime={handleUnlockLifetime}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  content: {
    paddingHorizontal: theme.space.lg,
    gap: theme.space.md,
  },
  flex: {
    flex: 1,
  },
  centered: {
    textAlign: 'center',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.space.md,
  },
  pill: {
    flexShrink: 1,
    minHeight: 40,
    justifyContent: 'center',
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.surface,
    paddingHorizontal: theme.space.md,
  },
  paceChip: {
    alignSelf: 'flex-start',
  },
  deckOfDay: {
    gap: theme.space.sm,
    borderRadius: theme.radius.lg,
    backgroundColor: theme.colors.accent,
    padding: theme.space.lg,
    marginBottom: 4,
    shadowColor: theme.colors.accentShadow,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 1,
    shadowRadius: 0,
    elevation: 4,
  },
  deckOfDayTag: {
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  deckOfDayName: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.md,
  },
  deckOfDayEmoji: {
    fontSize: 48,
    lineHeight: 56,
  },
  deckOfDayPlay: {
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.background,
  },
  deckOfDayPlayPressed: {
    transform: [{ translateY: 2 }],
  },
  sectionLabel: {
    marginTop: theme.space.sm,
  },
  grid: {
    gap: theme.space.sm,
  },
  gridRow: {
    flexDirection: 'row',
    gap: theme.space.sm,
  },
  gridCell: {
    flex: 1,
    // Equal columns whatever the label length.
    flexBasis: 0,
    minWidth: 0,
  },
  deckTile: {
    minHeight: 96,
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.space.xs,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surface,
    padding: theme.space.sm,
    // Every tile has the mix tile's border width, so the 3 columns stay equal.
    borderWidth: 2,
    borderColor: 'transparent',
  },
  mixTile: {
    backgroundColor: theme.colors.surfaceRaised,
    borderStyle: 'dashed',
    borderColor: theme.colors.accent,
  },
  tilePressed: {
    backgroundColor: theme.colors.surfaceRaised,
  },
  tileEmoji: {
    fontSize: 32,
    lineHeight: 38,
  },
  adBadge: {
    maxWidth: '100%',
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.surfaceRaised,
    paddingHorizontal: theme.space.xs + 2,
  },
  tileName: {
    textAlign: 'center',
  },
  tileCorner: {
    position: 'absolute',
    top: theme.space.xs,
    right: theme.space.xs,
  },
  todayBadge: {
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.accent,
    paddingHorizontal: theme.space.xs + 2,
  },
});
