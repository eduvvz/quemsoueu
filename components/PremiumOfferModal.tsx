import {
  BottomSheetBackdrop,
  BottomSheetBackdropProps,
  BottomSheetModal,
  BottomSheetScrollView,
} from '@gorhom/bottom-sheet';
import { useCallback, useEffect, useRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GameButton } from '@/components/ui/GameButton';
import { GameText } from '@/components/ui/GameText';
import { t } from '@/lib/i18n';
import { monetizationConfig, useMonetization } from '@/lib/monetization';
import { getPostHogClient } from '@/lib/posthog';
import type { PurchaseTrigger } from '@/lib/revenuecat';
import { theme } from '@/lib/theme';

type PremiumOfferModalProps = {
  visible: boolean;
  trigger?: PurchaseTrigger;
  categoryName?: string;
  adCooldownRemainingMs: number;
  canWatchAd: boolean;
  isRewardedAdLoading?: boolean;
  rewardedAdError?: string | null;
  isPurchaseLoading?: boolean;
  lifetimePrice?: string;
  pass24hPrice?: string;
  purchaseError?: string | null;
  onClose: () => void;
  onOpenCustomerCenter?: () => void;
  onRestorePurchases?: () => void;
  onWatchAdToUnlockSession: () => void;
  onUnlock24hPass: () => void;
  onUnlockLifetime: () => void;
};

function formatPrice(value: number) {
  return `${monetizationConfig.pricing.currency} ${value.toFixed(2)}`;
}

function formatCooldown(totalMs: number) {
  const totalSeconds = Math.ceil(totalMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = (totalSeconds % 60).toString().padStart(2, '0');

  return `${minutes}:${seconds}`;
}

export function PremiumOfferModal({
  visible,
  trigger = 'unknown',
  categoryName,
  adCooldownRemainingMs,
  canWatchAd,
  isRewardedAdLoading = false,
  rewardedAdError,
  isPurchaseLoading = false,
  lifetimePrice,
  pass24hPrice,
  purchaseError,
  onClose,
  onOpenCustomerCenter,
  onRestorePurchases,
  onWatchAdToUnlockSession,
  onUnlock24hPass,
  onUnlockLifetime,
}: PremiumOfferModalProps) {
  const insets = useSafeAreaInsets();
  const bottomSheetRef = useRef<BottomSheetModal>(null);
  const isCategoryUnlock = Boolean(categoryName);
  const { isPremiumUser } = useMonetization();
  const isPremiumUserRef = useRef(isPremiumUser);
  const wasPremiumWhenOpenedRef = useRef(isPremiumUser);
  // Free path the player took instead of buying (the sheet closes for these too).
  const alternativeRef = useRef<'watch_ad' | null>(null);
  // A store purchase still running: the player may yet become premium after the close.
  const isPurchaseLoadingRef = useRef(isPurchaseLoading);
  isPremiumUserRef.current = isPremiumUser;
  isPurchaseLoadingRef.current = isPurchaseLoading;

  useEffect(() => {
    if (visible) {
      wasPremiumWhenOpenedRef.current = isPremiumUserRef.current;
      alternativeRef.current = null;
      bottomSheetRef.current?.present();
      return;
    }

    bottomSheetRef.current?.dismiss();
  }, [visible]);

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        appearsOnIndex={0}
        disappearsOnIndex={-1}
        opacity={1}
        // Locked while a purchase runs, so closing can't race the purchase result.
        pressBehavior={isPurchaseLoading ? 'none' : 'close'}
        style={[props.style, styles.backdrop]}
      />
    ),
    [isPurchaseLoading]
  );

  let freeActionLabel = t('app.premium.freeCtaBrowse');

  if (isRewardedAdLoading) {
    freeActionLabel = t('app.premium.freeCtaLoading');
  } else if (isCategoryUnlock && canWatchAd) {
    freeActionLabel = t('app.premium.freeCtaAd');
  } else if (isCategoryUnlock) {
    freeActionLabel = t('app.premium.freeCtaCooldown', {
      time: formatCooldown(adCooldownRemainingMs),
    });
  }

  const isFreeDisabled = isRewardedAdLoading || (isCategoryUnlock && !canWatchAd);
  const passPriceLabel = pass24hPrice ?? formatPrice(monetizationConfig.pricing.pass24h);
  const lifetimePriceLabel = lifetimePrice ?? formatPrice(monetizationConfig.pricing.lifetime);


  return (
    <BottomSheetModal
      ref={bottomSheetRef}
      enableDynamicSizing
      backdropComponent={renderBackdrop}
      backgroundStyle={styles.sheetBackground}
      handleIndicatorStyle={styles.handle}
      enablePanDownToClose={!isPurchaseLoading}
      onDismiss={() => {
        // The sheet also closes after a successful purchase: became_premium tells a
        // conversion apart from a real dismissal.
        const becamePremium = isPremiumUserRef.current && !wasPremiumWhenOpenedRef.current;
        const alternative = alternativeRef.current;
        // Closed by the screen while the store was still processing (the player can't close it then).
        const purchasePending = isPurchaseLoadingRef.current;

        getPostHogClient().capture('paywall_dismissed', {
          has_category: isCategoryUnlock,
          trigger,
          became_premium: becamePremium,
          alternative,
          purchase_pending: purchasePending,
        });

        // Closed without buying or taking another path: triggers the "why not now?"
        // survey (survey event triggers can't filter on properties in PostHog's API).
        // Not while a purchase is pending: it may still succeed, and a buyer must not see it.
        if (!becamePremium && !alternative && !purchasePending) {
          getPostHogClient().capture('paywall_declined', {
            has_category: isCategoryUnlock,
            trigger,
          });
        }

        onClose();
      }}>
      <BottomSheetScrollView
        bounces={false}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.sheetContent,
          { paddingBottom: Math.max(insets.bottom + theme.space.xl, theme.space.xxl) },
        ]}>
        <View style={styles.hero}>
          <View style={styles.badge}>
            <GameText variant="label" tone="accent">
              {t('app.premium.offerBadge')}
            </GameText>
          </View>
          <GameText variant="title" style={styles.centered}>
            {categoryName
              ? t('app.premium.titleCategory', { category: categoryName })
              : t('app.premium.title')}
          </GameText>
        </View>

        <View style={styles.benefits}>
          {['benefitNoAds', 'benefitAllCategories', 'benefitUnlimitedPlay'].map((key) => (
            <View key={key} style={styles.benefit}>
              <GameText variant="label">{t(`app.premium.${key}`)}</GameText>
            </View>
          ))}
        </View>

        <View style={styles.options}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${t('app.premium.passLabel')}, ${passPriceLabel}. ${t('app.premium.passCta')}`}
            accessibilityState={{ disabled: isPurchaseLoading }}
            disabled={isPurchaseLoading}
            onPress={onUnlock24hPass}
            style={({ pressed }) => [
              styles.option,
              styles.optionPass,
              isPurchaseLoading && styles.optionDisabled,
              pressed && styles.pressed,
            ]}>
            <View style={[styles.valueBadge, styles.valueBadgeOnAccent]}>
              <GameText variant="label" tone="accent">
                {t('app.premium.mostPopular')}
              </GameText>
            </View>
            <View style={styles.optionCopy}>
              <GameText variant="heading" tone="onAccent">
                {t('app.premium.passLabel')}
              </GameText>
              <GameText variant="label" tone="onAccent">
                {isPurchaseLoading ? t('app.premium.purchaseLoading') : t('app.premium.passShort')}
              </GameText>
            </View>
            <GameText variant="title" tone="onAccent" style={styles.tabular}>
              {passPriceLabel}
            </GameText>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${t('app.premium.lifetimeLabel')}, ${lifetimePriceLabel}. ${t('app.premium.lifetimeCta')}`}
            accessibilityState={{ disabled: isPurchaseLoading }}
            disabled={isPurchaseLoading}
            onPress={onUnlockLifetime}
            style={({ pressed }) => [
              styles.option,
              styles.optionLifetime,
              isPurchaseLoading && styles.optionDisabled,
              pressed && styles.pressed,
            ]}>
            <View style={[styles.valueBadge, styles.valueBadgeOutline]}>
              <GameText variant="label" tone="accent">
                {t('app.premium.bestValue')}
              </GameText>
            </View>
            <View style={styles.optionCopy}>
              <GameText variant="heading" tone="accent">
                {t('app.premium.lifetimeLabel')}
              </GameText>
              <GameText variant="label" tone="muted">
                {isPurchaseLoading
                  ? t('app.premium.purchaseLoading')
                  : t('app.premium.lifetimeShort')}
              </GameText>
            </View>
            <GameText variant="title" style={styles.tabular}>
              {lifetimePriceLabel}
            </GameText>
          </Pressable>
        </View>

        {purchaseError ? (
          <GameText variant="label" style={styles.errorText}>
            {purchaseError}
          </GameText>
        ) : null}

        <Pressable
          accessibilityRole="button"
          disabled={isFreeDisabled}
          onPress={() => {
            alternativeRef.current = 'watch_ad';
            onWatchAdToUnlockSession();
          }}
          style={({ pressed }) => [
            styles.freeLink,
            isFreeDisabled && styles.optionDisabled,
            pressed && styles.pressed,
          ]}>
          <GameText variant="heading" style={styles.freeLinkText}>
            {freeActionLabel}
          </GameText>
          <GameText variant="label" tone="muted" style={styles.centered}>
            {t(
              isCategoryUnlock ? 'app.premium.freeDescription' : 'app.premium.freeDescriptionBrowse',
              { rounds: monetizationConfig.free.sessionRoundsPerAd }
            )}
          </GameText>
        </Pressable>
        {rewardedAdError ? (
          <GameText accessibilityRole="alert" variant="label" style={styles.errorText}>
            {rewardedAdError}
          </GameText>
        ) : null}

        <View style={styles.utilityActions}>
          {onRestorePurchases ? (
            <GameButton
              variant="link"
              label={t('app.premium.restorePurchases')}
              disabled={isPurchaseLoading}
              onPress={onRestorePurchases}
            />
          ) : null}
          {isPremiumUser && onOpenCustomerCenter ? (
            <GameButton
              variant="link"
              label={t('app.premium.managePurchases')}
              disabled={isPurchaseLoading}
              onPress={onOpenCustomerCenter}
            />
          ) : null}
          <GameButton
            variant="link"
            label={t('app.premium.notNow')}
            disabled={isPurchaseLoading}
            onPress={onClose}
          />
        </View>
      </BottomSheetScrollView>
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    backgroundColor: theme.colors.overlay,
  },
  sheetBackground: {
    backgroundColor: theme.colors.background,
    borderTopLeftRadius: theme.radius.lg,
    borderTopRightRadius: theme.radius.lg,
  },
  sheetContent: {
    gap: theme.space.md,
    paddingHorizontal: theme.space.lg,
    paddingTop: theme.space.sm,
  },
  handle: {
    width: 46,
    height: 5,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.textMuted,
  },
  centered: {
    textAlign: 'center',
  },
  tabular: {
    fontVariant: ['tabular-nums'],
  },
  hero: {
    alignItems: 'center',
    gap: theme.space.sm,
    paddingHorizontal: theme.space.sm,
  },
  badge: {
    borderRadius: theme.radius.pill,
    borderWidth: 1,
    borderColor: theme.colors.accent,
    paddingHorizontal: theme.space.md,
    paddingVertical: theme.space.xs,
  },
  benefits: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: theme.space.sm,
  },
  benefit: {
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.surface,
    paddingHorizontal: theme.space.md,
    paddingVertical: theme.space.xs,
  },
  options: {
    gap: theme.space.lg,
    marginTop: theme.space.sm,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.md,
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.space.lg,
    paddingVertical: theme.space.md,
  },
  optionPass: {
    backgroundColor: theme.colors.accent,
  },
  optionLifetime: {
    backgroundColor: theme.colors.surface,
    borderWidth: 2,
    borderColor: theme.colors.accent,
  },
  optionDisabled: {
    opacity: 0.5,
  },
  pressed: {
    transform: [{ scale: 0.99 }],
  },
  optionCopy: {
    flex: 1,
    gap: 2,
  },
  valueBadge: {
    position: 'absolute',
    top: -theme.space.sm,
    right: theme.space.md,
    borderRadius: theme.radius.pill,
    paddingHorizontal: theme.space.sm,
    paddingVertical: theme.space.xs,
  },
  valueBadgeOnAccent: {
    backgroundColor: theme.colors.onAccent,
    // Half the badge sits over the dark sheet, above the card: the outline keeps it visible.
    borderWidth: 1,
    borderColor: theme.colors.accent,
  },
  valueBadgeOutline: {
    borderWidth: 1,
    borderColor: theme.colors.accent,
    backgroundColor: theme.colors.background,
  },
  freeLink: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    gap: theme.space.xs,
    paddingHorizontal: theme.space.md,
  },
  freeLinkText: {
    textAlign: 'center',
    textDecorationLine: 'underline',
  },
  errorText: {
    color: theme.colors.pass,
    textAlign: 'center',
  },
  utilityActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    columnGap: theme.space.lg,
  },
});
