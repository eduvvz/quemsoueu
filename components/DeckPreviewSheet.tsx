import {
  BottomSheetBackdrop,
  BottomSheetModal,
  BottomSheetView,
  type BottomSheetBackdropProps,
} from '@gorhom/bottom-sheet';
import { useCallback, useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GameButton } from '@/components/ui/GameButton';
import { GameText } from '@/components/ui/GameText';
import type { CategoryItem } from '@/lib/category-items';
import { MIX_EMOJI, type DeckTile } from '@/lib/deck-catalog';
import { t } from '@/lib/i18n';
import { monetizationConfig } from '@/lib/monetization';
import { theme } from '@/lib/theme';

export type PreviewDeck = { kind: 'deck'; tile: DeckTile } | { kind: 'mix' };

export type DeckPreviewContentProps = {
  deck: PreviewDeck;
  sampleCards: CategoryItem[];
  /** Cards in the deck (or in every deck "Misturar tudo" plays). */
  totalCards: number;
  roundSeconds: number;
  /** A round or an ad is already starting: no action may fire twice. */
  isBusy: boolean;
  isAdLoading: boolean;
  adError: string | null;
  adCooldownRemainingMs: number;
  canWatchAd: boolean;
  onPlay: () => void;
  onWatchAdAndPlay: () => void;
  onUnlockAll: () => void;
};

function formatCooldown(totalMs: number) {
  const totalSeconds = Math.ceil(totalMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = (totalSeconds % 60).toString().padStart(2, '0');

  return `${minutes}:${seconds}`;
}

function getAdLabel(isAdLoading: boolean, canWatchAd: boolean, cooldownMs: number) {
  if (isAdLoading) {
    return t('app.preview.adLoading');
  }

  if (!canWatchAd && cooldownMs > 0) {
    return t('app.preview.adCooldown', { time: formatCooldown(cooldownMs) });
  }

  return t('app.preview.watchAd', { rounds: monetizationConfig.free.sessionRoundsPerAd });
}

/** What the preview shows: the deck, 3 sample cards and the way to play it. */
export function DeckPreviewContent({
  deck,
  sampleCards,
  totalCards,
  roundSeconds,
  isBusy,
  isAdLoading,
  adError,
  adCooldownRemainingMs,
  canWatchAd,
  onPlay,
  onWatchAdAndPlay,
  onUnlockAll,
}: DeckPreviewContentProps) {
  const isMix = deck.kind === 'mix';
  const tile = deck.kind === 'deck' ? deck.tile : null;
  const isLocked = tile?.isLocked ?? false;
  const emoji = tile ? tile.emoji : MIX_EMOJI;
  const name = tile ? t(tile.category.nameKey) : t('app.home.mixName');
  const description = tile ? t(tile.category.descriptionKey) : t('app.home.mixDescription');
  const moreCards = totalCards - sampleCards.length;

  return (
    <View style={styles.content}>
      <View style={styles.header}>
        <GameText style={styles.emoji}>{emoji}</GameText>
        <View style={styles.headerText}>
          <GameText variant="title" numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.8}>
            {name}
          </GameText>
          {isLocked ? (
            <GameText variant="label" tone="muted">
              🔒
            </GameText>
          ) : null}
        </View>
      </View>
      <GameText tone="muted">{description}</GameText>

      <View style={styles.cards}>
        {sampleCards.map((card) => (
          <View key={card.id} style={styles.card}>
            <GameText
              variant="label"
              tone="accent"
              numberOfLines={2}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
              style={styles.cardText}>
              {t(card.nameKey)}
            </GameText>
          </View>
        ))}
      </View>
      {moreCards > 0 ? (
        <GameText variant="label" tone="muted" style={styles.centered}>
          {t('app.preview.moreCards', { count: moreCards })}
        </GameText>
      ) : null}

      <View style={styles.actions}>
        {isLocked ? (
          <>
            <GameButton
              label={getAdLabel(isAdLoading, canWatchAd, adCooldownRemainingMs)}
              disabled={isBusy || isAdLoading || !canWatchAd}
              onPress={onWatchAdAndPlay}
            />
            <GameButton
              variant="secondary"
              size="md"
              label={t('app.preview.unlockAll')}
              disabled={isBusy}
              onPress={onUnlockAll}
            />
          </>
        ) : (
          <GameButton
            label={t('app.preview.play', { seconds: roundSeconds })}
            disabled={isBusy}
            onPress={onPlay}
          />
        )}
        {!isMix && tile?.adRoundsLeft ? (
          <GameText variant="label" tone="muted" style={styles.centered}>
            {t('app.preview.adRoundsLeft', { count: tile.adRoundsLeft })}
          </GameText>
        ) : null}
        {adError ? (
          <GameText variant="label" style={[styles.centered, styles.error]}>
            {adError}
          </GameText>
        ) : null}
      </View>
    </View>
  );
}

type DeckPreviewSheetProps = Omit<DeckPreviewContentProps, 'deck'> & {
  /** null keeps the sheet closed. */
  deck: PreviewDeck | null;
  onClose: () => void;
};

/** Bottom sheet holding the deck preview; opens whenever `deck` is set. */
export function DeckPreviewSheet({ deck, onClose, ...contentProps }: DeckPreviewSheetProps) {
  const insets = useSafeAreaInsets();
  const sheetRef = useRef<BottomSheetModal>(null);
  const isOpen = deck !== null;

  useEffect(() => {
    if (isOpen) {
      sheetRef.current?.present();
      return;
    }

    sheetRef.current?.dismiss();
  }, [isOpen]);

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        appearsOnIndex={0}
        disappearsOnIndex={-1}
        opacity={1}
        pressBehavior="close"
        style={[props.style, styles.backdrop]}
      />
    ),
    []
  );

  return (
    <BottomSheetModal
      ref={sheetRef}
      enableDynamicSizing
      enablePanDownToClose
      backdropComponent={renderBackdrop}
      backgroundStyle={styles.sheetBackground}
      handleIndicatorStyle={styles.handle}
      accessibilityLabel={t('app.preview.close')}
      onDismiss={onClose}>
      <BottomSheetView
        style={[
          styles.sheetBody,
          { paddingBottom: Math.max(insets.bottom + theme.space.lg, theme.space.xl) },
        ]}>
        {deck ? <DeckPreviewContent deck={deck} {...contentProps} /> : null}
      </BottomSheetView>
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: theme.space.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.md,
  },
  headerText: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.sm,
  },
  emoji: {
    fontSize: 40,
    lineHeight: 48,
  },
  cards: {
    flexDirection: 'row',
    gap: theme.space.sm,
    marginTop: theme.space.xs,
  },
  card: {
    flex: 1,
    minHeight: 64,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.sm,
    backgroundColor: theme.colors.background,
    padding: theme.space.sm,
  },
  cardText: {
    textAlign: 'center',
  },
  centered: {
    textAlign: 'center',
  },
  actions: {
    gap: theme.space.sm,
    marginTop: theme.space.sm,
  },
  error: {
    color: theme.colors.pass,
  },
  backdrop: {
    backgroundColor: theme.colors.overlay,
  },
  sheetBackground: {
    backgroundColor: theme.colors.surface,
    borderTopLeftRadius: theme.radius.lg,
    borderTopRightRadius: theme.radius.lg,
  },
  handle: {
    width: 46,
    height: 5,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.textMuted,
  },
  sheetBody: {
    paddingHorizontal: theme.space.xl,
    paddingTop: theme.space.sm,
  },
});
